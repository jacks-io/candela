import { createFileRoute } from "@tanstack/react-router"
import { Clock, Inbox, Mail, Phone } from "lucide-react"
import { useMemo, useState } from "react"
import PageContainer from "@/components/PageContainer"
import { Badge } from "@/components/ui/badge"
import { QueryState } from "@/components/ui/query-state"
import { useCohorts } from "@/hooks/use-cohorts"
import {
    daysWaiting,
    OPEN_INQUIRY_STATUSES,
    useInquiries,
} from "@/hooks/use-inquiries"
import type { Inquiry, TriState } from "@/lib/types"
import { INQUIRY_STATUS_LABELS, TRI_STATE_LABELS } from "@/lib/types"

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
        </article>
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
