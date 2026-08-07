import { createFileRoute, useNavigate } from "@tanstack/react-router"
import {
    AlertTriangle,
    Calendar,
    CheckCircle,
    ChevronRight,
    Church,
    FileCheck,
    Heart,
    Loader2,
    Mail,
    MapPin,
    MessageSquareText,
    Pencil,
    Phone,
    Plus,
    Save,
    Trash2,
    User,
    X,
    XCircle,
} from "lucide-react"
import { useId, useState } from "react"
import { AddressAutocomplete } from "@/components/address-autocomplete"
import { RecordMetadata } from "@/components/record-metadata"
import { Badge } from "@/components/ui/badge"
import { DatePicker } from "@/components/ui/date-picker"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { useCohorts } from "@/hooks/use-cohorts"
import {
    useCreateSacrament,
    useDeleteParticipant,
    useDeleteSacrament,
    useParticipant,
    useParticipantAttendance,
    useParticipantSacraments,
    useParticipantTransitions,
    useRecordTransition,
    useUpdateParticipant,
    useUpdateSacrament,
} from "@/hooks/use-participants"
import { useSessions, useUpdateSingleAttendance } from "@/hooks/use-sessions"
import { useSponsors } from "@/hooks/use-sponsors"
import { useStages } from "@/hooks/use-stages"
import { useAuth } from "@/lib/auth"
import {
    ATTENDANCE_STATUSES,
    type Attendance,
    getTrackForType,
    MARRIAGE_STATUS_LABELS,
    MARRIAGE_STATUSES,
    PARTICIPANT_STATUSES,
    PARTICIPANT_TYPE_LABELS,
    PARTICIPANT_TYPE_SHORT_LABELS,
    PARTICIPANT_TYPES,
    type Participant,
    type ParticipantWithRelations,
    SACRAMENT_TYPES,
    type SacramentReceived,
    type Session,
    type Stage,
    type StageTransitionWithDetails,
} from "@/lib/types"
import { parseLocalDate } from "@/lib/utils"

export const Route = createFileRoute("/participants/$id")({
    component: ParticipantDetail,
})

type TabId = "profile" | "journey" | "sacraments" | "attendance"

const tabs: { id: TabId; label: string }[] = [
    { id: "profile", label: "Profile" },
    { id: "journey", label: "Journey" },
    { id: "sacraments", label: "Sacraments" },
    { id: "attendance", label: "Attendance" },
]

const statusVariant = {
    active: "success",
    inactive: "secondary",
    withdrawn: "destructive",
    completed: "default",
    pending: "warning",
} as const

function ParticipantDetail() {
    const { id } = Route.useParams()
    const navigate = useNavigate()
    const { data: participant, isLoading } = useParticipant(id)
    const { data: transitions } = useParticipantTransitions(id)
    const { data: sacraments } = useParticipantSacraments(id)
    const { data: attendanceRecords } = useParticipantAttendance(id)
    const { data: cohorts } = useCohorts()
    const activeCohort = cohorts?.find((c) => c.isActive)
    const { data: sponsors } = useSponsors(activeCohort?.id)
    const deleteParticipant = useDeleteParticipant()
    const updateParticipantStatus = useUpdateParticipant()

    const [activeTab, setActiveTab] = useState<TabId>("profile")
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

    const handleDelete = async () => {
        await deleteParticipant.mutateAsync(id)
        navigate({ to: "/participants" })
    }

    if (isLoading) {
        return (
            <main className="flex items-center justify-center py-20">
                <Loader2 className="animate-spin text-muted-foreground" />
            </main>
        )
    }

    if (!participant) {
        return (
            <div className="p-4 text-center">
                <p className="text-muted-foreground">Participant not found.</p>
            </div>
        )
    }

    return (
        <div>
            {/* Pending Walk-In Action Bar */}
            {participant.status === "pending" && (
                <div className="animate-fade-up mb-6 rounded-xl border border-warning/30 bg-warning/5 p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-3">
                            <AlertTriangle
                                size={20}
                                className="shrink-0 text-warning"
                            />
                            <div>
                                <p className="text-sm font-semibold text-warning">
                                    Pending Walk-In
                                    <span className="ml-2 font-normal text-muted-foreground">
                                        Registered{" "}
                                        {participant.createdAt.toLocaleDateString(
                                            undefined,
                                            {
                                                month: "short",
                                                day: "numeric",
                                                year: "numeric",
                                            },
                                        )}
                                    </span>
                                </p>
                                <p className="text-xs text-muted-foreground">
                                    Review their information and approve or
                                    decline.
                                </p>
                            </div>
                        </div>
                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={() =>
                                    updateParticipantStatus.mutate({
                                        id: participant.id,
                                        status: "withdrawn",
                                    })
                                }
                                disabled={updateParticipantStatus.isPending}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-destructive/30 px-3 py-1.5 text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors"
                            >
                                <XCircle size={14} />
                                Decline
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    updateParticipantStatus.mutate({
                                        id: participant.id,
                                        status: "active",
                                    })
                                }
                                disabled={updateParticipantStatus.isPending}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-bold text-white hover:bg-emerald-700 transition-colors"
                            >
                                <CheckCircle size={14} />
                                Approve & Activate
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Header */}
            <div className="animate-fade-up stagger-1 mb-6 flex items-start justify-between">
                <div>
                    <h1 className="text-3xl font-bold leading-tight tracking-tight">
                        {participant.firstName} {participant.lastName}
                    </h1>
                    <div className="mt-1 flex flex-wrap gap-2">
                        <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${
                                participant.type === "catechumen"
                                    ? "border-info/40 bg-info/8 text-info"
                                    : participant.type ===
                                        "confirmation_candidate"
                                      ? "border-chart-3/40 bg-chart-3/8 text-chart-3"
                                      : "border-chart-4/40 bg-chart-4/8 text-chart-4"
                            }`}
                        >
                            {PARTICIPANT_TYPE_SHORT_LABELS[participant.type]}
                        </span>
                        <Badge
                            variant={statusVariant[participant.status]}
                            className="capitalize"
                        >
                            {participant.status}
                        </Badge>
                        <span className="text-sm text-muted-foreground">
                            {participant.currentStage.displayName}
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
                    createdAt={participant.createdAt}
                    updatedAt={participant.updatedAt}
                    createdBy={participant.createdByName}
                />
            </div>

            {/* Delete Confirmation Dialog */}
            {showDeleteConfirm && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                    <div className="card-float w-full max-w-sm p-6">
                        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
                            <Trash2 size={24} className="text-destructive" />
                        </div>
                        <h3 className="mb-1 text-xl font-semibold leading-snug">
                            Delete Participant
                        </h3>
                        <p className="mb-5 text-sm text-muted-foreground">
                            Are you sure you want to delete{" "}
                            <span className="font-medium text-foreground">
                                {participant.firstName} {participant.lastName}
                            </span>
                            ? All attendance records, stage transitions, and
                            sacrament records will also be deleted. This action
                            cannot be undone.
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
                                disabled={deleteParticipant.isPending}
                                className="inline-flex items-center gap-2 rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-white hover:bg-destructive/90 transition-colors disabled:opacity-50"
                            >
                                {deleteParticipant.isPending ? (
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

            {/* Tabs */}
            <div className="animate-fade-up stagger-2 mb-6 flex gap-1 overflow-x-auto rounded-lg bg-muted p-1">
                {tabs.map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                            activeTab === tab.id
                                ? "bg-background shadow-sm"
                                : "text-muted-foreground hover:text-foreground"
                        }`}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            {activeTab === "profile" && (
                <ProfileTab
                    participant={participant}
                    sponsors={sponsors ?? []}
                    sacraments={sacraments ?? []}
                />
            )}
            {activeTab === "journey" && (
                <JourneyTab
                    participantId={id}
                    currentStage={participant.currentStage}
                    transitions={transitions ?? []}
                    participantType={participant.type}
                />
            )}
            {activeTab === "sacraments" && (
                <SacramentsTab
                    participantId={id}
                    sacraments={sacraments ?? []}
                />
            )}
            {activeTab === "attendance" && (
                <AttendanceTab records={attendanceRecords ?? []} />
            )}
        </div>
    )
}

// ============================================================================
// Profile Tab (read-only)
// ============================================================================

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

function ProfileTab({
    participant,
    sponsors,
    sacraments,
}: {
    participant: ParticipantWithRelations
    sponsors: import("@/lib/types").Sponsor[]
    sacraments: SacramentReceived[]
}) {
    const { user } = useAuth()
    const updateParticipant = useUpdateParticipant()
    const updateSacrament = useUpdateSacrament()

    // Label association ids (BACKLOG A11Y-2)
    const fid = useId()

    // ── Contact editing state ──
    const [editingContact, setEditingContact] = useState(false)
    const [cFirst, setCFirst] = useState("")
    const [cLast, setCLast] = useState("")
    const [cEmail, setCEmail] = useState("")
    const [cPhone, setCPhone] = useState("")
    const [cAddress, setCAddress] = useState("")
    const [cCity, setCCity] = useState("")
    const [cState, setCState] = useState("")
    const [cZip, setCZip] = useState("")
    const [cDob, setCDob] = useState("")

    const openContactEdit = () => {
        setCFirst(participant.firstName)
        setCLast(participant.lastName)
        setCEmail(participant.email ?? "")
        setCPhone(participant.phone ?? "")
        setCAddress(participant.address ?? "")
        setCCity(participant.city ?? "")
        setCState(participant.state ?? "")
        setCZip(participant.zip ?? "")
        setCDob(participant.dateOfBirth ?? "")
        setEditingContact(true)
    }

    const saveContact = async () => {
        await updateParticipant.mutateAsync({
            id: participant.id,
            firstName: cFirst,
            lastName: cLast,
            email: cEmail || null,
            phone: cPhone || null,
            address: cAddress || null,
            city: cCity || null,
            state: cState || null,
            zip: cZip || null,
            dateOfBirth: cDob || null,
        })
        setEditingContact(false)
    }

    // ── OCIA editing state ──
    const [editingOcia, setEditingOcia] = useState(false)
    const [oType, setOType] = useState<Participant["type"]>("catechumen")
    const [oDenomination, setODenomination] = useState("")
    const [oSponsorId, setOSponsorId] = useState<string | null>(null)
    const [oMarriage, setOMarriage] = useState<
        NonNullable<Participant["marriageStatus"]> | ""
    >("")
    const [oStatus, setOStatus] = useState<Participant["status"]>("active")

    const openOciaEdit = () => {
        setOType(participant.type)
        setODenomination(participant.denominationOfOrigin ?? "")
        setOSponsorId(participant.sponsorId)
        setOMarriage(participant.marriageStatus ?? "")
        setOStatus(participant.status)
        setEditingOcia(true)
    }

    const saveOcia = async () => {
        await updateParticipant.mutateAsync({
            id: participant.id,
            type: oType,
            denominationOfOrigin: oDenomination || null,
            sponsorId: oSponsorId,
            marriageStatus: oMarriage || null,
            status: oStatus,
        })
        setEditingOcia(false)
    }

    // ── Notes state ──
    const [showNoteForm, setShowNoteForm] = useState(false)
    const [noteText, setNoteText] = useState("")

    const openNoteForm = () => {
        setNoteText("")
        setShowNoteForm(true)
    }

    const handleSaveNote = async () => {
        const trimmed = noteText.trim()
        if (!trimmed) return
        const now = new Date()
        const stamp = `[${user?.fullName ?? "Unknown"} — ${now.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}, ${now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}]`

        const existing = participant.notes?.trim() ?? ""
        const finalNotes = existing
            ? `${stamp}\n${trimmed}\n\n${existing}`
            : `${stamp}\n${trimmed}`

        await updateParticipant.mutateAsync({
            id: participant.id,
            notes: finalNotes,
        })
        setNoteText("")
        setShowNoteForm(false)
    }

    // ── Derived ──
    const address = [
        participant.address,
        participant.city,
        participant.state,
        participant.zip,
    ]
        .filter(Boolean)
        .join(", ")

    const inputClass =
        "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"

    return (
        <div className="space-y-6">
            <div className="grid gap-6 md:grid-cols-2">
                {/* ── Contact Information ── */}
                <div className="card-elevated p-5">
                    <div className="flex items-center justify-between mb-3">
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
                            <div>
                                <label
                                    htmlFor={`${fid}-address`}
                                    className="mb-1 block text-xs font-medium text-muted-foreground"
                                >
                                    Address
                                </label>
                                <AddressAutocomplete
                                    id={`${fid}-address`}
                                    value={cAddress}
                                    onChange={setCAddress}
                                    onSelect={(parsed) => {
                                        setCCity(parsed.city)
                                        setCState(parsed.state)
                                        setCZip(parsed.zip)
                                    }}
                                    className={inputClass}
                                />
                            </div>
                            <div className="grid grid-cols-3 gap-3">
                                <div>
                                    <label
                                        htmlFor={`${fid}-city`}
                                        className="mb-1 block text-xs font-medium text-muted-foreground"
                                    >
                                        City
                                    </label>
                                    <input
                                        id={`${fid}-city`}
                                        type="text"
                                        value={cCity}
                                        onChange={(e) =>
                                            setCCity(e.target.value)
                                        }
                                        className={inputClass}
                                    />
                                </div>
                                <div>
                                    <label
                                        htmlFor={`${fid}-state`}
                                        className="mb-1 block text-xs font-medium text-muted-foreground"
                                    >
                                        State
                                    </label>
                                    <input
                                        id={`${fid}-state`}
                                        type="text"
                                        value={cState}
                                        onChange={(e) =>
                                            setCState(e.target.value)
                                        }
                                        className={inputClass}
                                    />
                                </div>
                                <div>
                                    <label
                                        htmlFor={`${fid}-zip`}
                                        className="mb-1 block text-xs font-medium text-muted-foreground"
                                    >
                                        ZIP
                                    </label>
                                    <input
                                        id={`${fid}-zip`}
                                        type="text"
                                        value={cZip}
                                        onChange={(e) =>
                                            setCZip(e.target.value)
                                        }
                                        className={inputClass}
                                    />
                                </div>
                            </div>
                            <div>
                                <label
                                    htmlFor={`${fid}-dob`}
                                    className="mb-1 block text-xs font-medium text-muted-foreground"
                                >
                                    Date of Birth
                                </label>
                                <DatePicker
                                    id={`${fid}-dob`}
                                    value={cDob}
                                    onChange={setCDob}
                                />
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
                                        updateParticipant.isPending ||
                                        !cFirst.trim() ||
                                        !cLast.trim()
                                    }
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                                >
                                    {updateParticipant.isPending ? (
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
                                value={participant.email}
                            />
                            <InfoRow
                                icon={Phone}
                                label="Phone"
                                value={participant.phone}
                            />
                            <InfoRow
                                icon={MapPin}
                                label="Address"
                                value={address || null}
                            />
                            <InfoRow
                                icon={Calendar}
                                label="Date of Birth"
                                value={
                                    participant.dateOfBirth
                                        ? new Date(
                                              participant.dateOfBirth +
                                                  "T00:00:00",
                                          ).toLocaleDateString("en-US", {
                                              month: "2-digit",
                                              day: "2-digit",
                                              year: "numeric",
                                          })
                                        : null
                                }
                            />
                        </>
                    )}
                </div>

                {/* ── OCIA Details ── */}
                <div className="card-elevated p-5">
                    <div className="flex items-center justify-between mb-3">
                        <h3 className="text-lg font-semibold leading-snug">
                            OCIA Details
                        </h3>
                        {!editingOcia && (
                            <button
                                type="button"
                                onClick={openOciaEdit}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-accent transition-colors"
                            >
                                <Pencil size={12} />
                                Edit
                            </button>
                        )}
                    </div>

                    {editingOcia ? (
                        <div className="space-y-3 animate-fade-up">
                            <div>
                                <label
                                    htmlFor={`${fid}-status`}
                                    className="mb-1 block text-xs font-medium text-muted-foreground"
                                >
                                    Status
                                </label>
                                <Select
                                    value={oStatus}
                                    onValueChange={(v) =>
                                        setOStatus(v as Participant["status"])
                                    }
                                >
                                    <SelectTrigger
                                        id={`${fid}-status`}
                                        className="w-full rounded-lg capitalize"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {PARTICIPANT_STATUSES.filter(
                                            (s) => s !== "pending",
                                        ).map((s) => (
                                            <SelectItem
                                                key={s}
                                                value={s}
                                                className="capitalize"
                                            >
                                                {s}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div>
                                <label
                                    htmlFor={`${fid}-type`}
                                    className="mb-1 block text-xs font-medium text-muted-foreground"
                                >
                                    Type
                                </label>
                                <Select
                                    value={oType}
                                    onValueChange={(v) =>
                                        setOType(v as Participant["type"])
                                    }
                                >
                                    <SelectTrigger
                                        id={`${fid}-type`}
                                        className="w-full rounded-lg"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {PARTICIPANT_TYPES.map((t) => (
                                            <SelectItem key={t} value={t}>
                                                {PARTICIPANT_TYPE_LABELS[t]}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div>
                                <label
                                    htmlFor={`${fid}-denomination`}
                                    className="mb-1 block text-xs font-medium text-muted-foreground"
                                >
                                    Denomination of Origin
                                </label>
                                <input
                                    id={`${fid}-denomination`}
                                    type="text"
                                    value={oDenomination}
                                    onChange={(e) =>
                                        setODenomination(e.target.value)
                                    }
                                    placeholder="e.g. Baptist, Lutheran"
                                    className={inputClass}
                                />
                            </div>
                            <div>
                                <label
                                    htmlFor={`${fid}-marriage`}
                                    className="mb-1 block text-xs font-medium text-muted-foreground"
                                >
                                    Marriage Status
                                </label>
                                <Select
                                    value={oMarriage || "__none__"}
                                    onValueChange={(v) =>
                                        setOMarriage(
                                            v === "__none__"
                                                ? ""
                                                : (v as NonNullable<
                                                      Participant["marriageStatus"]
                                                  >),
                                        )
                                    }
                                >
                                    <SelectTrigger
                                        id={`${fid}-marriage`}
                                        className="w-full rounded-lg"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="__none__">
                                            Not specified
                                        </SelectItem>
                                        {MARRIAGE_STATUSES.map((s) => (
                                            <SelectItem key={s} value={s}>
                                                {MARRIAGE_STATUS_LABELS[s]}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div>
                                <label
                                    htmlFor={`${fid}-sponsor`}
                                    className="mb-1 block text-xs font-medium text-muted-foreground"
                                >
                                    Sponsor
                                </label>
                                <Select
                                    value={oSponsorId ?? "__none__"}
                                    onValueChange={(v) =>
                                        setOSponsorId(
                                            v === "__none__" ? null : v,
                                        )
                                    }
                                >
                                    <SelectTrigger
                                        id={`${fid}-sponsor`}
                                        className="w-full rounded-lg"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="__none__">
                                            None
                                        </SelectItem>
                                        {sponsors.map((s) => (
                                            <SelectItem key={s.id} value={s.id}>
                                                {s.firstName} {s.lastName}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="flex justify-end gap-2 pt-1">
                                <button
                                    type="button"
                                    onClick={() => setEditingOcia(false)}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-accent transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={saveOcia}
                                    disabled={updateParticipant.isPending}
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                                >
                                    {updateParticipant.isPending ? (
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
                                <AlertTriangle
                                    size={16}
                                    className="mt-0.5 shrink-0 text-muted-foreground"
                                />
                                <div>
                                    <div className="text-xs text-muted-foreground">
                                        Status
                                    </div>
                                    <Badge
                                        variant={
                                            statusVariant[participant.status]
                                        }
                                        className="mt-0.5 capitalize"
                                    >
                                        {participant.status}
                                    </Badge>
                                </div>
                            </div>
                            <InfoRow
                                icon={Church}
                                label="Type"
                                value={
                                    PARTICIPANT_TYPE_SHORT_LABELS[
                                        participant.type
                                    ]
                                }
                            />
                            <InfoRow
                                icon={ChevronRight}
                                label="Current Stage"
                                value={participant.currentStage.displayName}
                            />
                            {participant.denominationOfOrigin && (
                                <InfoRow
                                    icon={Church}
                                    label="Denomination of Origin"
                                    value={participant.denominationOfOrigin}
                                />
                            )}
                            <InfoRow
                                icon={Heart}
                                label="Marriage Status"
                                value={
                                    participant.marriageStatus
                                        ? MARRIAGE_STATUS_LABELS[
                                              participant.marriageStatus as keyof typeof MARRIAGE_STATUS_LABELS
                                          ]
                                        : null
                                }
                            />
                            {participant.sponsor && (
                                <InfoRow
                                    icon={User}
                                    label="Sponsor"
                                    value={`${participant.sponsor.firstName} ${participant.sponsor.lastName}`}
                                />
                            )}
                        </>
                    )}
                </div>
            </div>

            {/* ── Requirements Checklist ── */}
            <div className="card-elevated p-5">
                <div className="flex items-center gap-2 mb-3">
                    <FileCheck size={18} className="text-muted-foreground" />
                    <h3 className="text-lg font-semibold leading-snug">
                        Requirements Checklist
                    </h3>
                </div>
                <div className="divide-y divide-border">
                    <div className="flex items-center justify-between py-3">
                        <div>
                            <div className="text-sm font-medium">
                                Initial Interview
                            </div>
                            <div className="text-xs text-muted-foreground">
                                Has the initial interview been completed?
                            </div>
                        </div>
                        <Switch
                            checked={participant.interviewCompleted}
                            onCheckedChange={(checked) =>
                                updateParticipant.mutate({
                                    id: participant.id,
                                    interviewCompleted: checked,
                                })
                            }
                        />
                    </div>
                    <div className="flex items-center justify-between py-3">
                        <div>
                            <div className="text-sm font-medium">
                                Birth Certificate
                            </div>
                            <div className="text-xs text-muted-foreground">
                                Has a birth certificate been provided?
                            </div>
                        </div>
                        <Switch
                            checked={participant.birthCertificateProvided}
                            onCheckedChange={(checked) =>
                                updateParticipant.mutate({
                                    id: participant.id,
                                    birthCertificateProvided: checked,
                                })
                            }
                        />
                    </div>
                    <div className="flex items-center justify-between py-3">
                        <div>
                            <div className="text-sm font-medium">
                                Proof of Baptism
                            </div>
                            <div className="text-xs text-muted-foreground">
                                {sacraments.find(
                                    (s) => s.sacramentType === "baptism",
                                )
                                    ? "Toggle proof on file for baptism record"
                                    : "No baptism record — add one in the Sacraments tab"}
                            </div>
                        </div>
                        <Switch
                            checked={
                                sacraments.find(
                                    (s) => s.sacramentType === "baptism",
                                )?.proofProvided ?? false
                            }
                            disabled={
                                !sacraments.find(
                                    (s) => s.sacramentType === "baptism",
                                )
                            }
                            onCheckedChange={(checked) => {
                                const baptism = sacraments.find(
                                    (s) => s.sacramentType === "baptism",
                                )
                                if (baptism) {
                                    updateSacrament.mutate({
                                        id: baptism.id,
                                        participantId: participant.id,
                                        proofProvided: checked,
                                    })
                                }
                            }}
                        />
                    </div>
                </div>
            </div>

            {/* ── Notes ── */}
            <div className="card-elevated p-5">
                <div className="flex items-center justify-between mb-3">
                    <h3 className="text-lg font-semibold leading-snug">
                        Notes
                    </h3>
                    <button
                        type="button"
                        onClick={() =>
                            showNoteForm
                                ? setShowNoteForm(false)
                                : openNoteForm()
                        }
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                            showNoteForm
                                ? "border-primary/30 bg-primary/5 text-primary"
                                : "border-border hover:bg-accent"
                        }`}
                    >
                        <Plus
                            size={14}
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
                                placeholder="Add a note about this participant..."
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
                                            updateParticipant.isPending ||
                                            !noteText.trim()
                                        }
                                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                                    >
                                        {updateParticipant.isPending ? (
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

                {participant.notes ? (
                    <div className="space-y-3">
                        {parseNoteEntries(participant.notes).map((entry, i) => (
                            <div key={i} className="flex gap-3">
                                <MessageSquareText
                                    size={16}
                                    className="mt-0.5 shrink-0 text-muted-foreground"
                                />
                                <div className="min-w-0 flex-1">
                                    {entry.meta && (
                                        <div className="mb-0.5 text-xs text-muted-foreground">
                                            {entry.meta}
                                        </div>
                                    )}
                                    <p className="whitespace-pre-wrap text-sm">
                                        {entry.body}
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="flex flex-col items-center rounded-[var(--radius-card)] border-2 border-dashed border-border/40 px-8 py-10 text-center">
                        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted/40 text-muted-foreground/50">
                            <MessageSquareText size={26} />
                        </div>
                        <p
                            className="mt-4 text-lg font-semibold tracking-tight text-foreground"
                            style={{ fontFamily: "var(--font-heading)" }}
                        >
                            No notes yet
                        </p>
                        <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-muted-foreground">
                            Add a note to keep track of conversations,
                            follow-ups, or anything relevant.
                        </p>
                    </div>
                )}
            </div>
        </div>
    )
}

/** Parse notes text into entries. Entries are separated by metadata lines `[Author — Date, Time]`. */
function parseNoteEntries(
    raw: string,
): { meta: string | null; body: string }[] {
    const lines = raw.split("\n")
    const entries: { meta: string | null; body: string }[] = []
    let currentMeta: string | null = null
    let currentBody: string[] = []

    for (const line of lines) {
        const metaMatch = line.match(/^\[(.+?)\]$/)
        if (metaMatch) {
            if (currentBody.length > 0 || currentMeta) {
                const body = currentBody.join("\n").trim()
                if (body) entries.push({ meta: currentMeta, body })
            }
            currentMeta = metaMatch[1]
            currentBody = []
        } else {
            currentBody.push(line)
        }
    }
    const body = currentBody.join("\n").trim()
    if (body) entries.push({ meta: currentMeta, body })
    return entries
}

// ============================================================================
// Journey Tab — numbered stage progress + transition history + record new
// ============================================================================

const OCIA_RITE_NAMES = [
    "Rite of Acceptance into the Order of Catechumens",
    "Rite of Welcoming",
    "Rite of Election",
    "Call to Continuing Conversion",
    "Rite of Sending",
    "First Scrutiny",
    "Second Scrutiny",
    "Third Scrutiny",
    "Presentation of the Creed",
    "Presentation of the Lord's Prayer",
    "Preparation Rites (Holy Saturday)",
    "Sacraments of Initiation (Easter Vigil)",
] as const

const CONFIRMATION_RITE_NAMES = [
    "Enrollment for Confirmation",
    "Presentation of the Creed",
    "Rite of Confirmation",
] as const

function JourneyTab({
    participantId,
    currentStage,
    transitions,
    participantType,
}: {
    participantId: string
    currentStage: Stage
    transitions: StageTransitionWithDetails[]
    participantType: Participant["type"]
}) {
    const { user } = useAuth()
    const { data: stages } = useStages()
    const recordTransition = useRecordTransition()

    // Label association ids (BACKLOG A11Y-2)
    const fid = useId()

    const [showForm, setShowForm] = useState(false)
    const [toStageId, setToStageId] = useState("")
    const [date, setDate] = useState(() =>
        new Date().toISOString().slice(0, 10),
    )
    const [riteName, setRiteName] = useState("")
    const [customRite, setCustomRite] = useState("")
    const [notes, setNotes] = useState("")

    const openForm = () => {
        setToStageId("")
        setDate(new Date().toISOString().slice(0, 10))
        setRiteName("")
        setCustomRite("")
        setNotes("")
        setShowForm(true)
    }

    const handleSubmit = async () => {
        if (!toStageId || !user) return
        const finalRite =
            riteName === "__custom__" ? customRite || null : riteName || null
        await recordTransition.mutateAsync({
            participantId,
            fromStageId: currentStage.id || null,
            toStageId,
            date,
            riteName: finalRite,
            recordedBy: user.id,
            notes: notes || null,
        })
        setShowForm(false)
    }

    const track = getTrackForType(participantType)
    const riteNames =
        track === "confirmation" ? CONFIRMATION_RITE_NAMES : OCIA_RITE_NAMES
    const sortedStages = (stages ?? [])
        .filter((s) => s.track === track)
        .sort((a, b) => a.sortOrder - b.sortOrder)
    const currentIdx = sortedStages.findIndex((s) => s.id === currentStage.id)

    // Filter out current and completed (earlier) stages from transition options
    const completedIds = new Set(transitions.map((t) => t.fromStageId))
    completedIds.add(currentStage.id)
    const availableStages = sortedStages.filter((s) => !completedIds.has(s.id))

    const isEmpty = transitions.length === 0

    return (
        <div>
            {/* Record transition header — visible when has data or form open */}
            {(!isEmpty || showForm) && (
                <div className="flex items-center justify-between">
                    <h3 className="text-base font-medium leading-snug text-muted-foreground">
                        {transitions.length} transition
                        {transitions.length !== 1 ? "s" : ""} recorded
                    </h3>
                    <button
                        type="button"
                        onClick={() =>
                            showForm ? setShowForm(false) : openForm()
                        }
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                            showForm
                                ? "border-primary/30 bg-primary/5 text-primary"
                                : "border-border hover:bg-accent"
                        }`}
                    >
                        <Plus
                            size={14}
                            className={`transition-transform duration-300 ${showForm ? "rotate-45" : ""}`}
                        />
                        Record Transition
                    </button>
                </div>
            )}

            {/* Form — always in DOM so grid-template-rows animates */}
            <div
                className="grid transition-[grid-template-rows,margin-top] duration-400 ease-[var(--ease-spring)]"
                style={{
                    gridTemplateRows: showForm ? "1fr" : "0fr",
                    marginTop: showForm ? "1.5rem" : 0,
                }}
            >
                <div className="overflow-hidden">
                    <div
                        className={`rounded-xl border border-primary/20 bg-primary/5 p-4 transition-opacity duration-300 ${showForm ? "opacity-100" : "opacity-0"}`}
                    >
                        <h4 className="mb-3 text-base font-semibold leading-snug">
                            Record Stage Transition
                        </h4>
                        <div className="space-y-3">
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label
                                        htmlFor={`${fid}-stage`}
                                        className="mb-1 block text-sm font-medium"
                                    >
                                        New Stage
                                    </label>
                                    <Select
                                        value={toStageId || undefined}
                                        onValueChange={setToStageId}
                                    >
                                        <SelectTrigger
                                            id={`${fid}-stage`}
                                            className="w-full rounded-lg"
                                        >
                                            <SelectValue placeholder="Select a stage..." />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {availableStages.map((s) => (
                                                <SelectItem
                                                    key={s.id}
                                                    value={s.id}
                                                >
                                                    {s.sortOrder}.{" "}
                                                    {s.displayName}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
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
                            </div>
                            <div>
                                <label
                                    htmlFor={`${fid}-rite`}
                                    className="mb-1 block text-sm font-medium"
                                >
                                    Rite{" "}
                                    <span className="font-normal text-muted-foreground">
                                        (optional)
                                    </span>
                                </label>
                                <Select
                                    value={riteName || "__none__"}
                                    onValueChange={(v) =>
                                        setRiteName(v === "__none__" ? "" : v)
                                    }
                                >
                                    <SelectTrigger
                                        id={`${fid}-rite`}
                                        className="w-full rounded-lg"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="__none__">
                                            None
                                        </SelectItem>
                                        {riteNames.map((r) => (
                                            <SelectItem key={r} value={r}>
                                                {r}
                                            </SelectItem>
                                        ))}
                                        <SelectItem value="__custom__">
                                            Other (custom)...
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                                {riteName === "__custom__" && (
                                    <input
                                        type="text"
                                        value={customRite}
                                        onChange={(e) =>
                                            setCustomRite(e.target.value)
                                        }
                                        placeholder="Enter rite name..."
                                        className="mt-2 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                                        autoFocus
                                    />
                                )}
                            </div>
                            <div>
                                <label
                                    htmlFor={`${fid}-notes`}
                                    className="mb-1 block text-sm font-medium"
                                >
                                    Notes{" "}
                                    <span className="font-normal text-muted-foreground">
                                        (optional)
                                    </span>
                                </label>
                                <textarea
                                    id={`${fid}-notes`}
                                    rows={2}
                                    value={notes}
                                    onChange={(e) => setNotes(e.target.value)}
                                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                                />
                            </div>
                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowForm(false)}
                                    className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:bg-accent transition-colors"
                                >
                                    <X size={14} />
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleSubmit}
                                    disabled={
                                        recordTransition.isPending ||
                                        !toStageId ||
                                        !date
                                    }
                                    className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                                >
                                    {recordTransition.isPending ? (
                                        <Loader2
                                            size={14}
                                            className="animate-spin"
                                        />
                                    ) : (
                                        <Save size={14} />
                                    )}
                                    Record
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Stage progress indicator */}
            <div
                className={`card-elevated p-5 ${!isEmpty || showForm ? "mt-6" : ""}`}
            >
                <h4 className="mb-4 text-base font-medium leading-snug text-muted-foreground">
                    Stage Progress
                </h4>
                <div className="flex items-center gap-0">
                    {sortedStages.map((stage, idx) => {
                        const isCompleted = idx < currentIdx
                        const isCurrent = idx === currentIdx
                        return (
                            <div
                                key={stage.id}
                                className="flex flex-1 flex-col items-center"
                            >
                                <div className="flex w-full items-center">
                                    <div
                                        className={`h-0.5 flex-1 ${
                                            idx === 0
                                                ? "bg-transparent"
                                                : idx <= currentIdx
                                                  ? "bg-primary"
                                                  : "bg-border"
                                        }`}
                                    />
                                    <div
                                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                                            isCurrent
                                                ? "bg-primary text-primary-foreground ring-4 ring-primary/20"
                                                : isCompleted
                                                  ? "bg-primary text-primary-foreground"
                                                  : "bg-muted text-muted-foreground"
                                        }`}
                                    >
                                        {stage.sortOrder}
                                    </div>
                                    <div
                                        className={`h-0.5 flex-1 ${
                                            idx === sortedStages.length - 1
                                                ? "bg-transparent"
                                                : idx < currentIdx
                                                  ? "bg-primary"
                                                  : "bg-border"
                                        }`}
                                    />
                                </div>
                                <span
                                    className={`mt-2 text-center text-xs leading-tight ${
                                        isCurrent
                                            ? "font-semibold text-primary"
                                            : isCompleted
                                              ? "font-medium text-foreground"
                                              : "text-muted-foreground"
                                    }`}
                                >
                                    {stage.displayName}
                                </span>
                            </div>
                        )
                    })}
                </div>
            </div>

            {/* Past transitions */}
            {transitions.length > 0 ? (
                <div className="mt-6">
                    <h4 className="mb-3 text-base font-medium leading-snug text-muted-foreground">
                        History
                    </h4>
                    <div className="space-y-3">
                        {transitions.map((t) => (
                            <div
                                key={t.id}
                                className="card-elevated flex gap-4 p-4"
                            >
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                                    <ChevronRight size={20} />
                                </div>
                                <div>
                                    <div className="font-medium">
                                        {t.fromStage
                                            ? `${t.fromStage.displayName} → ${t.toStage.displayName}`
                                            : `Entered ${t.toStage.displayName}`}
                                    </div>
                                    {t.riteName && (
                                        <div className="text-sm text-muted-foreground">
                                            {t.riteName}
                                        </div>
                                    )}
                                    <div className="text-xs text-muted-foreground">
                                        {parseLocalDate(
                                            t.date,
                                        ).toLocaleDateString()}{" "}
                                        · Recorded by{" "}
                                        {t.recordedByProfile.fullName}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            ) : (
                !showForm && (
                    <div className="mt-6 flex flex-col items-center rounded-[var(--radius-card)] border-2 border-dashed border-border/40 px-8 py-10 text-center">
                        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted/40 text-muted-foreground/50">
                            <ChevronRight size={26} />
                        </div>
                        <p
                            className="mt-4 text-lg font-semibold tracking-tight text-foreground"
                            style={{ fontFamily: "var(--font-heading)" }}
                        >
                            No transitions recorded
                        </p>
                        <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-muted-foreground">
                            Track this participant's journey through the OCIA
                            stages.
                        </p>
                        <button
                            type="button"
                            onClick={openForm}
                            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                        >
                            <Plus size={16} />
                            Record Transition
                        </button>
                    </div>
                )
            )}
        </div>
    )
}

// ============================================================================
// Sacraments Tab — full CRUD
// ============================================================================

function SacramentsTab({
    participantId,
    sacraments,
}: {
    participantId: string
    sacraments: SacramentReceived[]
}) {
    const { user } = useAuth()
    const createSacrament = useCreateSacrament()

    // Label association ids (BACKLOG A11Y-2)
    const fid = useId()

    const [showAdd, setShowAdd] = useState(false)
    const [addType, setAddType] =
        useState<SacramentReceived["sacramentType"]>("baptism")
    const [addDate, setAddDate] = useState("")
    const [addLocation, setAddLocation] = useState("")
    const [addMinister, setAddMinister] = useState("")
    const [addNotes, setAddNotes] = useState("")
    const [addProof, setAddProof] = useState(false)

    const openAdd = () => {
        setAddType("baptism")
        setAddDate("")
        setAddLocation("")
        setAddMinister("")
        setAddNotes("")
        setAddProof(false)
        setShowAdd(true)
    }

    const handleAdd = async () => {
        await createSacrament.mutateAsync({
            participantId,
            sacramentType: addType,
            dateReceived: addDate,
            location: addLocation,
            minister: addMinister,
            notes: addNotes || null,
            proofProvided: addProof,
            createdBy: user?.id ?? null,
        })
        setShowAdd(false)
    }

    const isEmpty = sacraments.length === 0

    return (
        <div>
            {/* Header — visible when has data or form open */}
            {(!isEmpty || showAdd) && (
                <div className="flex items-center justify-between">
                    <h3 className="text-base font-medium leading-snug text-muted-foreground">
                        {sacraments.length} sacrament
                        {sacraments.length !== 1 ? "s" : ""} recorded
                    </h3>
                    <button
                        type="button"
                        onClick={() =>
                            showAdd ? setShowAdd(false) : openAdd()
                        }
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                            showAdd
                                ? "border-primary/30 bg-primary/5 text-primary"
                                : "border-border hover:bg-accent"
                        }`}
                    >
                        <Plus
                            size={14}
                            className={`transition-transform duration-300 ${showAdd ? "rotate-45" : ""}`}
                        />
                        Add Sacrament
                    </button>
                </div>
            )}

            {/* Form — always in DOM so grid-template-rows animates */}
            <div
                className="grid transition-[grid-template-rows,margin-top] duration-400 ease-[var(--ease-spring)]"
                style={{
                    gridTemplateRows: showAdd ? "1fr" : "0fr",
                    marginTop: showAdd ? "1rem" : 0,
                }}
            >
                <div className="overflow-hidden">
                    <div
                        className={`rounded-xl border border-primary/20 bg-primary/5 p-4 transition-opacity duration-300 ${showAdd ? "opacity-100" : "opacity-0"}`}
                    >
                        <h4 className="mb-3 text-base font-semibold leading-snug">
                            Record Sacrament
                        </h4>
                        <div className="space-y-3">
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label
                                        htmlFor={`${fid}-sacrament`}
                                        className="mb-1 block text-sm font-medium"
                                    >
                                        Sacrament
                                    </label>
                                    <Select
                                        value={addType}
                                        onValueChange={(v) =>
                                            setAddType(
                                                v as SacramentReceived["sacramentType"],
                                            )
                                        }
                                    >
                                        <SelectTrigger
                                            id={`${fid}-sacrament`}
                                            className="w-full rounded-lg capitalize"
                                        >
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {SACRAMENT_TYPES.map((t) => (
                                                <SelectItem
                                                    key={t}
                                                    value={t}
                                                    className="capitalize"
                                                >
                                                    {t}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div>
                                    <label
                                        htmlFor={`${fid}-date`}
                                        className="mb-1 block text-sm font-medium"
                                    >
                                        Date Received
                                    </label>
                                    <DatePicker
                                        id={`${fid}-date`}
                                        value={addDate}
                                        onChange={setAddDate}
                                    />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label
                                        htmlFor={`${fid}-location`}
                                        className="mb-1 block text-sm font-medium"
                                    >
                                        Location
                                    </label>
                                    <input
                                        id={`${fid}-location`}
                                        type="text"
                                        value={addLocation}
                                        onChange={(e) =>
                                            setAddLocation(e.target.value)
                                        }
                                        placeholder="e.g. Saint Michael Parish"
                                        className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                                    />
                                </div>
                                <div>
                                    <label
                                        htmlFor={`${fid}-minister`}
                                        className="mb-1 block text-sm font-medium"
                                    >
                                        Minister
                                    </label>
                                    <input
                                        id={`${fid}-minister`}
                                        type="text"
                                        value={addMinister}
                                        onChange={(e) =>
                                            setAddMinister(e.target.value)
                                        }
                                        placeholder="e.g. Fr. John Smith"
                                        className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                                    />
                                </div>
                            </div>
                            <div>
                                <label
                                    htmlFor={`${fid}-notes`}
                                    className="mb-1 block text-sm font-medium"
                                >
                                    Notes{" "}
                                    <span className="font-normal text-muted-foreground">
                                        (optional)
                                    </span>
                                </label>
                                <textarea
                                    id={`${fid}-notes`}
                                    rows={2}
                                    value={addNotes}
                                    onChange={(e) =>
                                        setAddNotes(e.target.value)
                                    }
                                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                                />
                            </div>
                            <div className="flex items-center justify-between">
                                <label
                                    htmlFor={`${fid}-proof`}
                                    className="text-sm font-medium"
                                >
                                    Proof on file
                                </label>
                                <Switch
                                    id={`${fid}-proof`}
                                    checked={addProof}
                                    onCheckedChange={setAddProof}
                                />
                            </div>
                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowAdd(false)}
                                    className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:bg-accent transition-colors"
                                >
                                    <X size={14} />
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleAdd}
                                    disabled={
                                        createSacrament.isPending ||
                                        !addDate ||
                                        !addLocation.trim() ||
                                        !addMinister.trim()
                                    }
                                    className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                                >
                                    {createSacrament.isPending ? (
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

            {/* Sacrament rows */}
            {sacraments.length === 0 && !showAdd ? (
                <div className="flex flex-col items-center rounded-[var(--radius-card)] border-2 border-dashed border-border/40 px-8 py-10 text-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted/40 text-muted-foreground/50">
                        <Church size={26} />
                    </div>
                    <p
                        className="mt-4 text-lg font-semibold tracking-tight text-foreground"
                        style={{ fontFamily: "var(--font-heading)" }}
                    >
                        No sacraments recorded
                    </p>
                    <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-muted-foreground">
                        Record sacraments this participant has received to track
                        their initiation progress.
                    </p>
                    <button
                        type="button"
                        onClick={openAdd}
                        className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                    >
                        <Plus size={16} />
                        Add Sacrament
                    </button>
                </div>
            ) : (
                <div className="mt-4 space-y-4">
                    {sacraments.map((s) => (
                        <SacramentRow
                            key={s.id}
                            sacrament={s}
                            participantId={participantId}
                        />
                    ))}
                </div>
            )}
        </div>
    )
}

function SacramentRow({
    sacrament,
    participantId,
}: {
    sacrament: SacramentReceived
    participantId: string
}) {
    const updateSacrament = useUpdateSacrament()
    const deleteSacrament = useDeleteSacrament()

    // Label association ids (BACKLOG A11Y-2)
    const fid = useId()

    const [editing, setEditing] = useState(false)
    const [showDelete, setShowDelete] = useState(false)
    const [editType, setEditType] = useState(sacrament.sacramentType)
    const [editDate, setEditDate] = useState(sacrament.dateReceived)
    const [editLocation, setEditLocation] = useState(sacrament.location)
    const [editMinister, setEditMinister] = useState(sacrament.minister)
    const [editNotes, setEditNotes] = useState(sacrament.notes ?? "")
    const [editProof, setEditProof] = useState(sacrament.proofProvided)

    const startEdit = () => {
        setEditType(sacrament.sacramentType)
        setEditDate(sacrament.dateReceived)
        setEditLocation(sacrament.location)
        setEditMinister(sacrament.minister)
        setEditNotes(sacrament.notes ?? "")
        setEditProof(sacrament.proofProvided)
        setEditing(true)
    }

    const handleSave = async () => {
        await updateSacrament.mutateAsync({
            id: sacrament.id,
            participantId,
            sacramentType: editType,
            dateReceived: editDate,
            location: editLocation,
            minister: editMinister,
            notes: editNotes || null,
            proofProvided: editProof,
        })
        setEditing(false)
    }

    const handleDelete = async () => {
        await deleteSacrament.mutateAsync({
            id: sacrament.id,
            participantId,
        })
    }

    if (editing) {
        return (
            <div className="card-elevated p-4">
                <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label
                                htmlFor={`${fid}-sacrament`}
                                className="mb-1 block text-sm font-medium"
                            >
                                Sacrament
                            </label>
                            <Select
                                value={editType}
                                onValueChange={(v) =>
                                    setEditType(
                                        v as SacramentReceived["sacramentType"],
                                    )
                                }
                            >
                                <SelectTrigger
                                    id={`${fid}-sacrament`}
                                    className="w-full rounded-lg capitalize"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {SACRAMENT_TYPES.map((t) => (
                                        <SelectItem
                                            key={t}
                                            value={t}
                                            className="capitalize"
                                        >
                                            {t}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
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
                                value={editDate}
                                onChange={setEditDate}
                            />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label
                                htmlFor={`${fid}-location`}
                                className="mb-1 block text-sm font-medium"
                            >
                                Location
                            </label>
                            <input
                                id={`${fid}-location`}
                                type="text"
                                value={editLocation}
                                onChange={(e) =>
                                    setEditLocation(e.target.value)
                                }
                                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                            />
                        </div>
                        <div>
                            <label
                                htmlFor={`${fid}-minister`}
                                className="mb-1 block text-sm font-medium"
                            >
                                Minister
                            </label>
                            <input
                                id={`${fid}-minister`}
                                type="text"
                                value={editMinister}
                                onChange={(e) =>
                                    setEditMinister(e.target.value)
                                }
                                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                            />
                        </div>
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
                            rows={2}
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                        />
                    </div>
                    <div className="flex items-center justify-between">
                        <label
                            htmlFor={`${fid}-proof`}
                            className="text-sm font-medium"
                        >
                            Proof on file
                        </label>
                        <Switch
                            id={`${fid}-proof`}
                            checked={editProof}
                            onCheckedChange={setEditProof}
                        />
                    </div>
                    <div className="flex justify-end gap-2">
                        <button
                            type="button"
                            onClick={() => setEditing(false)}
                            className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:bg-accent transition-colors"
                        >
                            <X size={14} />
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={
                                updateSacrament.isPending ||
                                !editDate ||
                                !editLocation.trim() ||
                                !editMinister.trim()
                            }
                            className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                        >
                            {updateSacrament.isPending ? (
                                <Loader2 size={14} className="animate-spin" />
                            ) : (
                                <Save size={14} />
                            )}
                            Save
                        </button>
                    </div>
                </div>
            </div>
        )
    }

    return (
        <div className="card-elevated p-4">
            <div className="flex items-start justify-between">
                <div>
                    <div className="flex items-center gap-2">
                        <span className="font-medium capitalize">
                            {sacrament.sacramentType}
                        </span>
                        {sacrament.proofProvided && (
                            <Badge variant="outline" className="text-xs">
                                Proof on file
                            </Badge>
                        )}
                        <span className="text-sm text-muted-foreground">
                            {new Date(
                                sacrament.dateReceived,
                            ).toLocaleDateString()}
                        </span>
                    </div>
                    <div className="mt-1 text-sm text-muted-foreground">
                        {sacrament.location} · {sacrament.minister}
                    </div>
                    {sacrament.notes && (
                        <div className="mt-2 text-sm">{sacrament.notes}</div>
                    )}
                </div>
                <div className="flex gap-1">
                    <button
                        type="button"
                        onClick={startEdit}
                        className="rounded-md p-1.5 text-muted-foreground hover:text-foreground transition-colors"
                        title="Edit"
                    >
                        <Pencil size={14} />
                    </button>
                    <button
                        type="button"
                        onClick={() => setShowDelete(true)}
                        className="rounded-md p-1.5 text-muted-foreground hover:text-destructive transition-colors"
                        title="Delete"
                    >
                        <Trash2 size={14} />
                    </button>
                </div>
            </div>

            {/* Delete confirmation */}
            {showDelete && (
                <div className="mt-3 rounded-lg border-2 border-destructive/30 bg-destructive/5 p-3">
                    <p className="mb-2 text-sm">
                        Delete this{" "}
                        <span className="font-medium capitalize">
                            {sacrament.sacramentType}
                        </span>{" "}
                        record? This cannot be undone.
                    </p>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => setShowDelete(false)}
                            className="rounded-md border border-border px-2 py-1 text-xs hover:bg-accent transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={handleDelete}
                            disabled={deleteSacrament.isPending}
                            className="inline-flex items-center gap-1 rounded-md bg-destructive px-2 py-1 text-xs text-white hover:bg-destructive/90 transition-colors disabled:opacity-50"
                        >
                            {deleteSacrament.isPending ? (
                                <Loader2 size={12} className="animate-spin" />
                            ) : (
                                <Trash2 size={12} />
                            )}
                            Delete
                        </button>
                    </div>
                </div>
            )}
        </div>
    )
}

// ============================================================================
// Attendance Tab — with inline status changes
// ============================================================================

function AttendanceTab({ records }: { records: Attendance[] }) {
    const { data: sessions } = useSessions()
    const updateAttendance = useUpdateSingleAttendance()

    if (records.length === 0) {
        return (
            <div className="flex flex-col items-center rounded-[var(--radius-card)] border-2 border-dashed border-border/40 px-8 py-10 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted/40 text-muted-foreground/50">
                    <Calendar size={26} />
                </div>
                <p
                    className="mt-4 text-lg font-semibold tracking-tight text-foreground"
                    style={{ fontFamily: "var(--font-heading)" }}
                >
                    No attendance yet
                </p>
                <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-muted-foreground">
                    Attendance will appear here as sessions are recorded.
                </p>
            </div>
        )
    }

    const grouped = records.reduce(
        (acc, r) => {
            const session = (sessions ?? []).find((s) => s.id === r.sessionId)
            if (session) {
                acc.push({ ...r, session })
            }
            return acc
        },
        [] as (Attendance & { session: Session })[],
    )

    const handleStatusChange = (
        record: Attendance,
        newStatus: Attendance["status"],
    ) => {
        updateAttendance.mutate({
            id: record.id,
            sessionId: record.sessionId,
            participantId: record.participantId,
            status: newStatus,
        })
    }

    return (
        <div className="space-y-2">
            {grouped.slice(0, 20).map((r) => (
                <div
                    key={r.id}
                    className="row-interactive flex items-center justify-between p-3"
                >
                    <div>
                        <div className="text-sm font-medium">
                            {r.session.topic}
                        </div>
                        <div className="text-xs text-muted-foreground">
                            {parseLocalDate(
                                r.session.date,
                            ).toLocaleDateString()}
                        </div>
                    </div>
                    <Select
                        value={r.status}
                        onValueChange={(v) =>
                            handleStatusChange(r, v as Attendance["status"])
                        }
                    >
                        <SelectTrigger
                            size="sm"
                            className={`rounded-md text-xs font-medium capitalize ${
                                r.status === "present"
                                    ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                    : r.status === "absent"
                                      ? "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300"
                                      : r.status === "excused"
                                        ? "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300"
                                        : "border-border bg-muted text-muted-foreground"
                            }`}
                        >
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {ATTENDANCE_STATUSES.map((s) => (
                                <SelectItem
                                    key={s}
                                    value={s}
                                    className="capitalize"
                                >
                                    {s}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
            ))}
        </div>
    )
}
