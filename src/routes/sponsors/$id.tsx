import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import {
    Loader2,
    Mail,
    MessageSquareText,
    Pencil,
    Phone,
    Plus,
    Save,
    Trash2,
    User,
    Users,
    X,
} from "lucide-react"
import { useId, useState } from "react"
import { RecordMetadata } from "@/components/record-metadata"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import {
    useParticipants,
    useParticipantsBySponsor,
    useUpdateParticipant,
} from "@/hooks/use-participants"
import {
    useDeleteSponsor,
    useSponsor,
    useUpdateSponsor,
} from "@/hooks/use-sponsors"
import { useAuth } from "@/lib/auth"

export const Route = createFileRoute("/sponsors/$id")({
    component: SponsorDetail,
})

const inputClass =
    "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"

function InfoRow({
    icon: Icon,
    label,
    value,
}: {
    icon: React.ComponentType<{ size: number; className?: string }>
    label: string
    value: string | null | undefined
}) {
    return (
        <div className="flex items-start gap-3 py-2">
            <Icon size={16} className="mt-0.5 shrink-0 text-muted-foreground" />
            <div>
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className="text-sm">{value || "—"}</div>
            </div>
        </div>
    )
}

function SponsorDetail() {
    const { id } = Route.useParams()
    const navigate = useNavigate()
    const { user } = useAuth()
    const { data: sponsor, isLoading } = useSponsor(id)
    const { data: assignedParticipants = [] } = useParticipantsBySponsor(id)
    const updateSponsor = useUpdateSponsor()
    const deleteSponsor = useDeleteSponsor()

    // Label association ids (BACKLOG A11Y-2)
    const fid = useId()

    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
    const [showAssign, setShowAssign] = useState(false)

    // ── Contact editing state ──
    const [editingContact, setEditingContact] = useState(false)
    const [cFirst, setCFirst] = useState("")
    const [cLast, setCLast] = useState("")
    const [cEmail, setCEmail] = useState("")
    const [cPhone, setCPhone] = useState("")

    const openContactEdit = () => {
        if (!sponsor) return
        setCFirst(sponsor.firstName)
        setCLast(sponsor.lastName)
        setCEmail(sponsor.email ?? "")
        setCPhone(sponsor.phone ?? "")
        setEditingContact(true)
    }

    const saveContact = async () => {
        await updateSponsor.mutateAsync({
            id,
            firstName: cFirst,
            lastName: cLast,
            email: cEmail || null,
            phone: cPhone || null,
        })
        setEditingContact(false)
    }

    // ── Details editing state ──
    const [editingDetails, setEditingDetails] = useState(false)
    const [dParishMember, setDParishMember] = useState(true)
    const [dNotes, setDNotes] = useState("")

    const openDetailsEdit = () => {
        if (!sponsor) return
        setDParishMember(sponsor.isParishMember)
        setDNotes(sponsor.notes ?? "")
        setEditingDetails(true)
    }

    const saveDetails = async () => {
        await updateSponsor.mutateAsync({
            id,
            isParishMember: dParishMember,
            notes: dNotes || null,
        })
        setEditingDetails(false)
    }

    // ── Notes state ──
    const [showNoteForm, setShowNoteForm] = useState(false)
    const [noteText, setNoteText] = useState("")

    const handleSaveNote = async () => {
        const trimmed = noteText.trim()
        if (!trimmed) return
        const now = new Date()
        const stamp = `[${user?.fullName ?? "Unknown"} — ${now.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}, ${now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}]`

        const existing = sponsor?.notes?.trim() ?? ""
        const finalNotes = existing
            ? `${stamp}\n${trimmed}\n\n${existing}`
            : `${stamp}\n${trimmed}`

        await updateSponsor.mutateAsync({
            id,
            notes: finalNotes,
        })
        setNoteText("")
        setShowNoteForm(false)
    }

    const handleDelete = async () => {
        await deleteSponsor.mutateAsync(id)
        navigate({ to: "/sponsors" })
    }

    if (isLoading) {
        return (
            <main className="flex items-center justify-center py-20">
                <Loader2 className="animate-spin text-muted-foreground" />
            </main>
        )
    }

    if (!sponsor) {
        return (
            <div className="p-4 text-center">
                <p className="text-muted-foreground">Sponsor not found.</p>
            </div>
        )
    }

    return (
        <div>
            {/* Header */}
            <div className="animate-fade-up mb-6 flex items-start justify-between">
                <div>
                    <h1 className="text-3xl font-bold leading-tight tracking-tight">
                        {sponsor.firstName} {sponsor.lastName}
                    </h1>
                    <div className="mt-1 flex flex-wrap gap-2">
                        <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
                                sponsor.isParishMember
                                    ? "border-success/40 bg-success/8 text-success"
                                    : "border-chart-5/40 bg-chart-5/8 text-chart-5"
                            }`}
                        >
                            {sponsor.isParishMember
                                ? "Parish Member"
                                : "Non-Member"}
                        </span>
                        <span className="text-sm text-muted-foreground">
                            {assignedParticipants.length} participant
                            {assignedParticipants.length !== 1 ? "s" : ""}{" "}
                            assigned
                        </span>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => setShowDeleteConfirm(true)}
                    className="inline-flex items-center gap-2 rounded-lg border border-destructive/30 px-3 py-2 text-sm text-destructive hover:bg-destructive/10 transition-colors"
                >
                    <Trash2 size={14} />
                </button>
            </div>

            <div className="mb-6 -mt-4">
                <RecordMetadata
                    createdAt={sponsor.createdAt}
                    updatedAt={sponsor.updatedAt}
                    createdBy={sponsor.createdByName}
                />
            </div>

            {/* Delete Confirmation */}
            {showDeleteConfirm && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                    <div className="card-float w-full max-w-sm p-6">
                        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
                            <Trash2 size={24} className="text-destructive" />
                        </div>
                        <h3 className="mb-1 text-xl font-semibold leading-snug">
                            Delete Sponsor
                        </h3>
                        <p className="mb-5 text-sm text-muted-foreground">
                            Are you sure you want to delete{" "}
                            <span className="font-medium text-foreground">
                                {sponsor.firstName} {sponsor.lastName}
                            </span>
                            ?
                            {assignedParticipants.length > 0 &&
                                ` ${assignedParticipants.length} participant${assignedParticipants.length > 1 ? "s" : ""} will be unassigned.`}{" "}
                            This action cannot be undone.
                        </p>
                        <div className="flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setShowDeleteConfirm(false)}
                                className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-accent transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleDelete}
                                disabled={deleteSponsor.isPending}
                                className="inline-flex items-center gap-2 rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-white hover:bg-destructive/90 transition-colors disabled:opacity-50"
                            >
                                {deleteSponsor.isPending ? (
                                    <Loader2
                                        size={14}
                                        className="animate-spin"
                                    />
                                ) : (
                                    <Trash2 size={14} />
                                )}
                                Delete
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Card grid */}
            <div className="animate-fade-up stagger-1 grid gap-6 md:grid-cols-2">
                {/* ── Contact Information ── */}
                <div className="card-elevated p-5">
                    <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-lg font-semibold leading-snug">
                            Contact Information
                        </h3>
                        {!editingContact && (
                            <button
                                type="button"
                                onClick={openContactEdit}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-accent transition-colors"
                            >
                                <Pencil size={12} />
                                Edit
                            </button>
                        )}
                    </div>

                    {editingContact ? (
                        <div className="space-y-3 animate-fade-up">
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label
                                        htmlFor={`${fid}-first`}
                                        className="mb-1 block text-xs font-medium text-muted-foreground"
                                    >
                                        First Name
                                    </label>
                                    <input
                                        id={`${fid}-first`}
                                        type="text"
                                        value={cFirst}
                                        onChange={(e) =>
                                            setCFirst(e.target.value)
                                        }
                                        className={inputClass}
                                    />
                                </div>
                                <div>
                                    <label
                                        htmlFor={`${fid}-last`}
                                        className="mb-1 block text-xs font-medium text-muted-foreground"
                                    >
                                        Last Name
                                    </label>
                                    <input
                                        id={`${fid}-last`}
                                        type="text"
                                        value={cLast}
                                        onChange={(e) =>
                                            setCLast(e.target.value)
                                        }
                                        className={inputClass}
                                    />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label
                                        htmlFor={`${fid}-email`}
                                        className="mb-1 block text-xs font-medium text-muted-foreground"
                                    >
                                        Email
                                    </label>
                                    <input
                                        id={`${fid}-email`}
                                        type="email"
                                        value={cEmail}
                                        onChange={(e) =>
                                            setCEmail(e.target.value)
                                        }
                                        className={inputClass}
                                    />
                                </div>
                                <div>
                                    <label
                                        htmlFor={`${fid}-phone`}
                                        className="mb-1 block text-xs font-medium text-muted-foreground"
                                    >
                                        Phone
                                    </label>
                                    <input
                                        id={`${fid}-phone`}
                                        type="tel"
                                        value={cPhone}
                                        onChange={(e) =>
                                            setCPhone(e.target.value)
                                        }
                                        className={inputClass}
                                    />
                                </div>
                            </div>
                            <div className="flex justify-end gap-2 pt-1">
                                <button
                                    type="button"
                                    onClick={() => setEditingContact(false)}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-accent transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={saveContact}
                                    disabled={
                                        updateSponsor.isPending ||
                                        !cFirst.trim() ||
                                        !cLast.trim()
                                    }
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                                >
                                    {updateSponsor.isPending ? (
                                        <Loader2
                                            size={14}
                                            className="animate-spin"
                                        />
                                    ) : (
                                        <Save size={14} />
                                    )}
                                    Save
                                </button>
                            </div>
                        </div>
                    ) : (
                        <>
                            <InfoRow
                                icon={Mail}
                                label="Email"
                                value={sponsor.email}
                            />
                            <InfoRow
                                icon={Phone}
                                label="Phone"
                                value={sponsor.phone}
                            />
                        </>
                    )}
                </div>

                {/* ── Sponsor Details ── */}
                <div className="card-elevated p-5">
                    <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-lg font-semibold leading-snug">
                            Sponsor Details
                        </h3>
                        {!editingDetails && (
                            <button
                                type="button"
                                onClick={openDetailsEdit}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-accent transition-colors"
                            >
                                <Pencil size={12} />
                                Edit
                            </button>
                        )}
                    </div>

                    {editingDetails ? (
                        <div className="space-y-3 animate-fade-up">
                            <div className="flex items-center justify-between rounded-lg border border-border/60 bg-muted/30 p-3">
                                <div className="text-sm">Parish Member</div>
                                <Switch
                                    checked={dParishMember}
                                    onCheckedChange={setDParishMember}
                                />
                            </div>
                            <div>
                                <label
                                    htmlFor={`${fid}-notes`}
                                    className="mb-1 block text-xs font-medium text-muted-foreground"
                                >
                                    Notes
                                </label>
                                <textarea
                                    id={`${fid}-notes`}
                                    rows={3}
                                    value={dNotes}
                                    onChange={(e) => setDNotes(e.target.value)}
                                    className={`${inputClass} resize-none`}
                                />
                            </div>
                            <div className="flex justify-end gap-2 pt-1">
                                <button
                                    type="button"
                                    onClick={() => setEditingDetails(false)}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-accent transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={saveDetails}
                                    disabled={updateSponsor.isPending}
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                                >
                                    {updateSponsor.isPending ? (
                                        <Loader2
                                            size={14}
                                            className="animate-spin"
                                        />
                                    ) : (
                                        <Save size={14} />
                                    )}
                                    Save
                                </button>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="flex items-start gap-3 py-2">
                                <User
                                    size={16}
                                    className="mt-0.5 shrink-0 text-muted-foreground"
                                />
                                <div>
                                    <div className="text-xs text-muted-foreground">
                                        Parish Member
                                    </div>
                                    <div className="text-sm">
                                        {sponsor.isParishMember ? "Yes" : "No"}
                                    </div>
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </div>

            {/* ── Assigned Participants ── */}
            <div className="animate-fade-up stagger-2 card-elevated mt-6 p-5">
                <div className="mb-3 flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-lg font-semibold leading-snug">
                        <Users size={16} className="text-muted-foreground" />
                        Assigned Participants
                    </h3>
                    <button
                        type="button"
                        onClick={() => setShowAssign(!showAssign)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                            showAssign
                                ? "border-primary/30 bg-primary/5 text-primary"
                                : "border-border hover:bg-accent"
                        }`}
                    >
                        <Plus
                            size={12}
                            className={`transition-transform duration-300 ${showAssign ? "rotate-45" : ""}`}
                        />
                        Assign
                    </button>
                </div>

                {showAssign && (
                    <AssignParticipantPicker
                        sponsorId={id}
                        assignedIds={assignedParticipants.map((p) => p.id)}
                        onClose={() => setShowAssign(false)}
                    />
                )}

                {assignedParticipants.length === 0 ? (
                    <p className="text-sm text-muted-foreground italic">
                        No participants assigned yet.
                    </p>
                ) : (
                    <div className="space-y-2">
                        {assignedParticipants.map((p) => (
                            <AssignedParticipantRow
                                key={p.id}
                                participant={p}
                            />
                        ))}
                    </div>
                )}
            </div>

            {/* ── Notes ── */}
            <div className="animate-fade-up stagger-3 card-elevated mt-6 p-5">
                <div className="mb-3 flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-lg font-semibold leading-snug">
                        <MessageSquareText
                            size={16}
                            className="text-muted-foreground"
                        />
                        Notes
                    </h3>
                    <button
                        type="button"
                        onClick={() => {
                            if (showNoteForm) {
                                setShowNoteForm(false)
                            } else {
                                setNoteText("")
                                setShowNoteForm(true)
                            }
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                            showNoteForm
                                ? "border-primary/30 bg-primary/5 text-primary"
                                : "border-border hover:bg-accent"
                        }`}
                    >
                        <Plus
                            size={12}
                            className={`transition-transform duration-300 ${showNoteForm ? "rotate-45" : ""}`}
                        />
                        Add Note
                    </button>
                </div>

                <div
                    className="grid transition-[grid-template-rows] duration-400 ease-[var(--ease-spring)]"
                    style={{ gridTemplateRows: showNoteForm ? "1fr" : "0fr" }}
                >
                    <div className="overflow-hidden">
                        <div
                            className={`rounded-xl border border-primary/20 bg-primary/5 p-4 mb-4 transition-opacity duration-300 ${showNoteForm ? "opacity-100" : "opacity-0"}`}
                        >
                            <textarea
                                rows={4}
                                value={noteText}
                                onChange={(e) => setNoteText(e.target.value)}
                                placeholder="Add a note about this sponsor..."
                                className={inputClass}
                            />
                            <div className="mt-3 flex items-center justify-between">
                                <span className="text-xs text-muted-foreground">
                                    Posting as {user?.fullName ?? "Unknown"}
                                </span>
                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowNoteForm(false)}
                                        className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-accent transition-colors"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleSaveNote}
                                        disabled={
                                            !noteText.trim() ||
                                            updateSponsor.isPending
                                        }
                                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                                    >
                                        {updateSponsor.isPending ? (
                                            <Loader2
                                                size={14}
                                                className="animate-spin"
                                            />
                                        ) : (
                                            <Save size={14} />
                                        )}
                                        Save
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {sponsor.notes ? (
                    <p className="whitespace-pre-wrap text-sm">
                        {sponsor.notes}
                    </p>
                ) : (
                    !showNoteForm && (
                        <p className="text-sm text-muted-foreground italic">
                            No notes yet.
                        </p>
                    )
                )}
            </div>
        </div>
    )
}

// ============================================================================
// Assigned Participant Row
// ============================================================================
function AssignedParticipantRow({
    participant,
}: {
    participant: {
        id: string
        firstName: string
        lastName: string
        type: string
    }
}) {
    const updateParticipant = useUpdateParticipant()
    const [confirming, setConfirming] = useState(false)

    const handleUnassign = () => {
        updateParticipant.mutate(
            { id: participant.id, sponsorId: null },
            { onSuccess: () => setConfirming(false) },
        )
    }

    if (confirming) {
        return (
            <div className="rounded-lg border-2 border-destructive/30 bg-destructive/5 p-3">
                <p className="mb-2 text-sm">
                    Remove{" "}
                    <span className="font-medium">
                        {participant.firstName} {participant.lastName}
                    </span>{" "}
                    from this sponsor?
                </p>
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={() => setConfirming(false)}
                        className="rounded-md border border-border px-2 py-1 text-xs hover:bg-accent transition-colors"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleUnassign}
                        disabled={updateParticipant.isPending}
                        className="inline-flex items-center gap-1 rounded-md bg-destructive px-2 py-1 text-xs text-white hover:bg-destructive/90 transition-colors disabled:opacity-50"
                    >
                        {updateParticipant.isPending ? (
                            <Loader2 size={12} className="animate-spin" />
                        ) : (
                            <X size={12} />
                        )}
                        Remove
                    </button>
                </div>
            </div>
        )
    }

    return (
        <div className="row-interactive flex items-center gap-3 p-3">
            <Link
                to="/participants/$id"
                params={{ id: participant.id }}
                className="flex flex-1 items-center gap-3 hover:text-primary transition-colors"
            >
                <User size={16} className="shrink-0 text-muted-foreground" />
                <span className="text-sm font-medium">
                    {participant.firstName} {participant.lastName}
                </span>
                <Badge variant="outline" className="capitalize text-xs">
                    {participant.type}
                </Badge>
            </Link>
            <button
                type="button"
                onClick={() => setConfirming(true)}
                className="shrink-0 rounded-md p-1 text-muted-foreground hover:text-destructive transition-colors"
                title="Unassign participant"
            >
                <X size={14} />
            </button>
        </div>
    )
}

// ============================================================================
// Assign Participant Picker
// ============================================================================
function AssignParticipantPicker({
    sponsorId,
    assignedIds,
    onClose,
}: {
    sponsorId: string
    assignedIds: string[]
    onClose: () => void
}) {
    const { data: allParticipants } = useParticipants()
    const updateParticipant = useUpdateParticipant()
    const [search, setSearch] = useState("")

    const unassigned = (allParticipants ?? []).filter(
        (p) =>
            p.status === "active" &&
            !assignedIds.includes(p.id) &&
            (!p.sponsorId || p.sponsorId === sponsorId),
    )

    const filtered = unassigned.filter((p) => {
        if (!search) return true
        const name = `${p.firstName} ${p.lastName}`.toLowerCase()
        return name.includes(search.toLowerCase())
    })

    const handleAssign = (participantId: string) => {
        updateParticipant.mutate({
            id: participantId,
            sponsorId,
        })
    }

    return (
        <div className="mb-4 rounded-lg border border-primary/20 bg-primary/5 p-3">
            <input
                type="text"
                placeholder="Search participants..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="mb-2 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                autoFocus
            />
            <div className="max-h-48 space-y-1 overflow-y-auto">
                {filtered.length === 0 ? (
                    <p className="py-2 text-center text-xs text-muted-foreground">
                        No unassigned participants found
                    </p>
                ) : (
                    filtered.map((p) => (
                        <button
                            key={p.id}
                            type="button"
                            onClick={() => handleAssign(p.id)}
                            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent transition-colors"
                        >
                            <Plus size={12} className="text-primary" />
                            {p.firstName} {p.lastName}
                            <Badge
                                variant="outline"
                                className="ml-auto capitalize text-xs"
                            >
                                {p.type}
                            </Badge>
                        </button>
                    ))
                )}
            </div>
            <button
                type="button"
                onClick={onClose}
                className="mt-2 w-full rounded-md py-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
                Done
            </button>
        </div>
    )
}
