import { createFileRoute } from "@tanstack/react-router"
import { Clock, Inbox, Mail, Phone, UserRound } from "lucide-react"
import { useMemo, useState } from "react"
import PageContainer from "@/components/PageContainer"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { FormField } from "@/components/ui/field"
import { QueryState } from "@/components/ui/query-state"
import { Textarea } from "@/components/ui/textarea"
import { useCohorts } from "@/hooks/use-cohorts"
import {
    daysWaiting,
    OPEN_INQUIRY_STATUSES,
    useAdmitInquiry,
    useInquiries,
    useTriageInquiry,
} from "@/hooks/use-inquiries"
import { useStages } from "@/hooks/use-stages"
import { useTeam } from "@/hooks/use-team"
import { useAuth } from "@/lib/auth"
import type { Inquiry, InquiryStatus, Participant, TriState } from "@/lib/types"
import {
    getTrackForType,
    INQUIRY_STATUS_LABELS,
    PARTICIPANT_TYPE_LABELS,
    PARTICIPANT_TYPES,
    TRI_STATE_LABELS,
} from "@/lib/types"

export const Route = createFileRoute("/inquiries")({
    component: InquiriesQueue,
})

/**
 * The intake queue.
 *
 * This is deliberately NOT an approval queue. The Church does not reject
 * inquirers — readiness is discerned months later at the Rite of Acceptance, not
 * at a web form. So the primary action here is *logging the conversation*, and
 * the outcomes are admit / refer / hold / contacted. `declined` exists as a rare
 * director-only exception and is not offered in the default action set.
 *
 * Two things the design docs call launch requirements rather than polish, both
 * present below: an assigned reviewer, and an ageing indicator. An unanswered
 * form is worse than no form — someone works up the courage to contact a church
 * and hears nothing back.
 */
function InquiriesQueue() {
    const { data: cohorts } = useCohorts()
    const openCohort = cohorts?.find((c) => c.enrollmentState === "open")
    const [showAll, setShowAll] = useState(false)

    const query = useInquiries({
        statuses: showAll ? undefined : OPEN_INQUIRY_STATUSES,
    })

    return (
        <PageContainer>
            <div className="animate-fade-up mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="font-heading text-3xl leading-tight font-bold tracking-tight md:text-4xl">
                        Inquiries
                    </h1>
                    <p className="text-muted-foreground text-sm">
                        People who have reached out through{" "}
                        <span className="font-medium">Becoming Catholic</span>
                        {openCohort
                            ? ` — sign-ups open for ${openCohort.name}`
                            : " — sign-ups are currently closed"}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => setShowAll((v) => !v)}
                    className="text-muted-foreground hover:text-foreground h-11 self-start rounded-lg border px-4 text-sm font-medium transition-colors"
                >
                    {showAll ? "Show open only" : "Show all"}
                </button>
            </div>

            <QueryState
                query={query}
                error="We couldn't load the inquiry queue."
                empty={<EmptyQueue showAll={showAll} />}
            >
                {(inquiries) => (
                    <ul className="flex flex-col gap-3">
                        {inquiries.map((inq) => (
                            <li key={inq.id}>
                                <InquiryCard inquiry={inq} />
                            </li>
                        ))}
                    </ul>
                )}
            </QueryState>
        </PageContainer>
    )
}

function EmptyQueue({ showAll }: { showAll: boolean }) {
    return (
        <div className="card-inset flex flex-col items-center gap-3 px-8 py-14 text-center">
            <div className="bg-gold/10 text-gold flex h-14 w-14 items-center justify-center rounded-2xl">
                <Inbox size={26} />
            </div>
            <p className="font-heading text-lg">
                {showAll ? "No inquiries yet" : "Nothing waiting"}
            </p>
            <p className="text-muted-foreground max-w-sm text-sm">
                {showAll
                    ? "When someone fills in the Becoming Catholic form, they'll appear here."
                    : "Every inquiry has been picked up. Switch to “Show all” to see the ones already handled."}
            </p>
        </div>
    )
}

/**
 * Ageing. The thresholds are deliberately short: this is someone waiting to
 * hear back from a church, not a support ticket.
 */
function ageTone(days: number): { label: string; className: string } {
    if (days >= 14)
        return {
            label: `Waiting ${days} days`,
            className: "bg-destructive/10 text-destructive",
        }
    if (days >= 7)
        return {
            label: `Waiting ${days} days`,
            className: "bg-gold/15 text-gold",
        }
    if (days <= 0)
        return { label: "Today", className: "bg-muted text-muted-foreground" }
    return {
        label: `${days}d ago`,
        className: "bg-muted text-muted-foreground",
    }
}

function AssigneeBadge({ id }: { id: string | null }) {
    const { user } = useAuth()
    const { data: team } = useTeam(user?.parishId)
    const who = id ? team?.find((p) => p.id === id) : undefined

    if (!id) {
        return (
            <span className="text-destructive bg-destructive/10 inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium">
                <UserRound size={11} />
                Unassigned
            </span>
        )
    }
    return (
        <span className="text-muted-foreground bg-muted inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium">
            <UserRound size={11} />
            {who?.fullName ?? "Assigned"}
        </span>
    )
}

function InquiryCard({ inquiry }: { inquiry: Inquiry }) {
    const age = useMemo(() => ageTone(daysWaiting(inquiry)), [inquiry])
    const needsAttention = inquiry.status === "new"

    return (
        <article
            className={`card-elevated p-5 transition-shadow hover:shadow-md ${
                needsAttention ? "border-gold/40 border-l-4" : ""
            }`}
        >
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 className="font-heading text-lg leading-tight">
                        {inquiry.preferredName
                            ? `${inquiry.preferredName} (${inquiry.firstName}) ${inquiry.lastName}`
                            : `${inquiry.firstName} ${inquiry.lastName}`}
                    </h2>
                    <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                        {inquiry.email && (
                            <a
                                className="hover:text-foreground inline-flex items-center gap-1.5"
                                href={`mailto:${inquiry.email}`}
                            >
                                <Mail size={13} />
                                {inquiry.email}
                            </a>
                        )}
                        {inquiry.phone && (
                            <a
                                className="hover:text-foreground inline-flex items-center gap-1.5"
                                href={`tel:${inquiry.phone}`}
                            >
                                <Phone size={13} />
                                {inquiry.phone}
                            </a>
                        )}
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    {/*
                        An ageing badge with no owner still does not answer the
                        only question that matters when something has been
                        sitting for nine days: who is supposed to pick this up?
                        Assigned on arrival from the parish default reviewer.
                    */}
                    <AssigneeBadge id={inquiry.assignedReviewerId} />
                    <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium ${age.className}`}
                    >
                        <Clock size={11} />
                        {age.label}
                    </span>
                    <Badge variant="outline">
                        {INQUIRY_STATUS_LABELS[inquiry.status]}
                    </Badge>
                </div>
            </div>

            {/*
                Raw answers, verbatim. Nothing here derives a canonical type, and
                no suggestion is shown — `catechumen` means UNBAPTIZED, which is
                a determination made from evidence by the director. Auto-deriving
                it, even as a default, is BACKLOG DOM-3 in a new place.
            */}
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
                <Answer label="Baptized" value={inquiry.baptismStatus} />
                <Answer
                    label="Catholic church"
                    value={inquiry.raisedCatholic}
                />
                <Answer label="Adult" value={inquiry.isAdult ? "yes" : "no"} />
                {inquiry.baptismTradition && (
                    <div>
                        <dt className="text-muted-foreground text-xs">
                            Tradition
                        </dt>
                        <dd className="mt-0.5">{inquiry.baptismTradition}</dd>
                    </div>
                )}
            </dl>

            {!inquiry.isAdult && (
                <p className="text-destructive mt-3 text-sm font-medium">
                    Under 18 — guardian contact required before any meeting.
                    {inquiry.guardianName
                        ? ` Guardian: ${inquiry.guardianName}`
                        : ""}
                </p>
            )}

            {inquiry.interestNote && (
                <blockquote className="border-gold/40 text-muted-foreground mt-4 border-l-2 pl-4 text-sm whitespace-pre-line italic">
                    {inquiry.interestNote}
                </blockquote>
            )}

            <InquiryActions inquiry={inquiry} />
        </article>
    )
}

/**
 * What a director can do with an inquiry.
 *
 * Logging the conversation comes first and is one click. Admitting is a
 * deliberate, second-order action behind a dialog, because it creates a
 * participant and requires a canonical judgement. `Decline` is absent: the
 * Church does not reject inquirers, and an intake queue should not offer a
 * reject button just because the schema can express one.
 */
function InquiryActions({ inquiry }: { inquiry: Inquiry }) {
    const triage = useTriageInquiry()
    const [admitOpen, setAdmitOpen] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const terminal =
        inquiry.status === "admitted" ||
        inquiry.status === "withdrawn" ||
        inquiry.status === "spam"

    if (terminal) return null

    const setStatus = async (status: InquiryStatus) => {
        setError(null)
        try {
            await triage.mutateAsync({ id: inquiry.id, status })
        } catch (e) {
            setError(
                e instanceof Error
                    ? e.message
                    : "That didn't save. Nothing has changed.",
            )
        }
    }

    return (
        <>
            {error && (
                <p
                    role="alert"
                    className="text-destructive border-destructive/30 bg-destructive/5 mt-4 rounded-lg border px-3 py-2 text-xs"
                >
                    {error}
                </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-4">
                {inquiry.status !== "contacted" && (
                    <TriageButton
                        onClick={() => setStatus("contacted")}
                        pending={triage.isPending}
                    >
                        Mark contacted
                    </TriageButton>
                )}
                {inquiry.status !== "held" && (
                    <TriageButton
                        onClick={() => setStatus("held")}
                        pending={triage.isPending}
                    >
                        Hold
                    </TriageButton>
                )}
                {inquiry.status !== "referred" && (
                    <TriageButton
                        onClick={() => setStatus("referred")}
                        pending={triage.isPending}
                    >
                        Refer elsewhere
                    </TriageButton>
                )}

                <div className="ml-auto">
                    <Button size="touch" onClick={() => setAdmitOpen(true)}>
                        Admit to the cohort…
                    </Button>
                </div>
            </div>

            <AdmitDialog
                inquiry={inquiry}
                open={admitOpen}
                onOpenChange={setAdmitOpen}
            />
        </>
    )
}

function TriageButton({
    onClick,
    pending,
    children,
}: {
    onClick: () => void
    pending: boolean
    children: React.ReactNode
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={pending}
            className="text-muted-foreground hover:text-foreground h-11 rounded-lg border px-3 text-sm font-medium transition-colors disabled:opacity-50"
        >
            {children}
        </button>
    )
}

/**
 * Admit an inquirer as a participant.
 *
 * THE CANONICAL TYPE IS NOT PRE-SELECTED, AND MUST NOT BE.
 *
 * `catechumen` means UNBAPTIZED. That is a determination made from evidence —
 * a certificate, a witness, a conversation — by the director. The form's
 * baptism answers are shown right above this dialog as raw material for that
 * judgement, but the app deriving a default from them, even a "helpful" one,
 * is precisely BACKLOG DOM-3: a silent default that records someone as never
 * baptized because nobody corrected a pre-filled field.
 *
 * A doubtful baptism resolves to `candidate` flagged for conditional baptism,
 * never to `catechumen` — which is why the guidance below is shown rather than
 * assumed. The rationale is required so the reasoning survives the person who
 * made it.
 */
function AdmitDialog({
    inquiry,
    open,
    onOpenChange,
}: {
    inquiry: Inquiry
    open: boolean
    onOpenChange: (open: boolean) => void
}) {
    const admit = useAdmitInquiry()
    const { user } = useAuth()
    const { data: stages } = useStages()
    const [type, setType] = useState<Participant["type"] | null>(null)
    const [rationale, setRationale] = useState("")

    // The TRACK follows from the type — that is mechanical, not canonical.
    // The type itself is never inferred.
    const track = type ? getTrackForType(type) : null
    const stage = stages
        ?.filter((s) => (s.track ?? "ocia") === track)
        .sort((a, b) => a.sortOrder - b.sortOrder)[0]

    const ready = Boolean(type && rationale.trim().length >= 10 && stage)

    return (
        <ConfirmDialog
            open={open}
            onOpenChange={(next) => {
                if (!next) {
                    setType(null)
                    setRationale("")
                }
                onOpenChange(next)
            }}
            title={`Admit ${inquiry.firstName} ${inquiry.lastName}`}
            description="This creates a participant record and starts their journey. The inquiry is kept and linked."
            confirmLabel="Admit"
            cancelLabel="Not yet"
            pending={admit.isPending}
            confirmDisabled={!ready}
            onConfirm={async () => {
                if (!type || !stage) return
                await admit.mutateAsync({
                    id: inquiry.id,
                    derivedType: type,
                    currentStageId: stage.id,
                    rationale: rationale.trim(),
                    actorId: user?.id ?? null,
                })
            }}
        >
            <div className="space-y-4">
                <fieldset>
                    <legend className="text-sm font-medium">
                        Which applies to them?
                    </legend>
                    <p className="text-muted-foreground mt-1 text-xs">
                        Their answers are on the card behind this dialog. Choose
                        from what you know — nothing is pre-selected on purpose.
                    </p>
                    <div className="mt-3 space-y-2">
                        {PARTICIPANT_TYPES.map((t) => (
                            <label
                                key={t}
                                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition-colors ${
                                    type === t
                                        ? "border-gold bg-gold/5"
                                        : "hover:bg-accent"
                                }`}
                            >
                                <input
                                    type="radio"
                                    name={`admit-type-${inquiry.id}`}
                                    checked={type === t}
                                    onChange={() => setType(t)}
                                    className="mt-0.5"
                                />
                                <span>{PARTICIPANT_TYPE_LABELS[t]}</span>
                            </label>
                        ))}
                    </div>
                    <p className="text-muted-foreground mt-2 text-xs">
                        If the baptism is doubtful rather than absent, choose
                        Candidate and note it below — a doubtful baptism is
                        never treated as no baptism.
                    </p>
                </fieldset>

                <FormField
                    label="Why — for the record"
                    hint="Kept with the participant so the reasoning outlives whoever made it. At least a sentence."
                >
                    {(control) => (
                        <Textarea
                            {...control}
                            rows={3}
                            value={rationale}
                            onChange={(e) => setRationale(e.target.value)}
                            placeholder="e.g. Baptismal certificate seen — St Mark's Lutheran, 1994. Received into full communion."
                        />
                    )}
                </FormField>

                {stage && (
                    <p className="text-muted-foreground text-xs">
                        Starting stage:{" "}
                        <span className="text-foreground font-medium">
                            {stage.displayName}
                        </span>
                    </p>
                )}
            </div>
        </ConfirmDialog>
    )
}

function Answer({ label, value }: { label: string; value: TriState | null }) {
    return (
        <div>
            <dt className="text-muted-foreground text-xs">{label}</dt>
            <dd className="mt-0.5">{value ? TRI_STATE_LABELS[value] : "—"}</dd>
        </div>
    )
}
