import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { supabase } from "@/lib/supabase"
import type { Inquiry, InquiryStatus, Participant, TriState } from "@/lib/types"

/**
 * Staff-side reads of the intake queue.
 *
 * These run as `authenticated` against the three staff RLS policies from
 * migration 0006. Until SEC-3 lands, `auth.uid()` is NULL and every one of these
 * returns nothing — which is the correct fail-closed behaviour, not a bug.
 * `anon` holds zero privileges on `inquiries` by design.
 */

function mapInquiry(row: Record<string, unknown>): Inquiry {
    return {
        id: row.id as string,
        parishId: row.parish_id as string,
        cohortId: row.cohort_id as string,
        firstName: row.first_name as string,
        lastName: row.last_name as string,
        preferredName: (row.preferred_name as string) ?? null,
        email: (row.email as string) ?? null,
        phone: (row.phone as string) ?? null,
        preferredContact: row.preferred_contact as Inquiry["preferredContact"],
        postalCode: (row.postal_code as string) ?? null,
        isAdult: row.is_adult as boolean,
        guardianName: (row.guardian_name as string) ?? null,
        guardianEmail: (row.guardian_email as string) ?? null,
        guardianPhone: (row.guardian_phone as string) ?? null,
        baptismStatus: row.baptism_status as TriState,
        baptismTradition: (row.baptism_tradition as string) ?? null,
        raisedCatholic: (row.raised_catholic as TriState) ?? null,
        receivedCommunion: (row.received_communion as TriState) ?? null,
        beenConfirmed: (row.been_confirmed as TriState) ?? null,
        hasBaptismRecord: (row.has_baptism_record as TriState) ?? null,
        interestNote: (row.interest_note as string) ?? null,
        howHeard: (row.how_heard as string) ?? null,
        locale: row.locale as string,
        consentContact: row.consent_contact as boolean,
        privacyNoticeVersion: row.privacy_notice_version as string,
        status: row.status as InquiryStatus,
        statusChangedAt: new Date(row.status_changed_at as string),
        duplicateOfId: (row.duplicate_of_id as string) ?? null,
        assignedReviewerId: (row.assigned_reviewer_id as string) ?? null,
        reviewedBy: (row.reviewed_by as string) ?? null,
        reviewedAt: row.reviewed_at
            ? new Date(row.reviewed_at as string)
            : null,
        derivedType: (row.derived_type as Participant["type"]) ?? null,
        derivedTypeRationale: (row.derived_type_rationale as string) ?? null,
        reviewNotes: (row.review_notes as string) ?? null,
        declineReason: (row.decline_reason as string) ?? null,
        promotedParticipantId: (row.promoted_participant_id as string) ?? null,
        promotedAt: row.promoted_at
            ? new Date(row.promoted_at as string)
            : null,
        promotedBy: (row.promoted_by as string) ?? null,
        source: row.source as Inquiry["source"],
        submissionToken: row.submission_token as string,
        submitterFingerprint: null,
        fingerprintSaltDate: (row.fingerprint_salt_date as string) ?? null,
        honeypotTripped: row.honeypot_tripped as boolean,
        captchaVerified: row.captcha_verified as boolean,
        spamScore: row.spam_score as number,
        possibleDuplicate: row.possible_duplicate as boolean,
        timeToSubmitMs: (row.time_to_submit_ms as number) ?? null,
        createdAt: new Date(row.created_at as string),
        updatedAt: new Date(row.updated_at as string),
        deletedAt: row.deleted_at ? new Date(row.deleted_at as string) : null,
    }
}

/** Statuses that still need someone to do something. */
export const OPEN_INQUIRY_STATUSES: InquiryStatus[] = [
    "new",
    "contacted",
    "held",
]

export function useInquiries(opts?: {
    cohortId?: string
    statuses?: InquiryStatus[]
}) {
    const statuses = opts?.statuses
    const cohortId = opts?.cohortId
    return useQuery({
        queryKey: ["inquiries", { cohortId, statuses }],
        queryFn: async (): Promise<Inquiry[]> => {
            let query = supabase
                .from("inquiries")
                .select("*")
                .is("deleted_at", null)
                .order("created_at", { ascending: true })
            if (cohortId) query = query.eq("cohort_id", cohortId)
            if (statuses?.length) query = query.in("status", statuses)
            const { data, error } = await query
            if (error) throw error
            return (data ?? []).map(mapInquiry)
        },
    })
}

export function useInquiry(id: string) {
    return useQuery({
        queryKey: ["inquiries", id],
        queryFn: async (): Promise<Inquiry | undefined> => {
            const { data, error } = await supabase
                .from("inquiries")
                .select("*")
                .eq("id", id)
                .maybeSingle()
            if (error) throw error
            return data ? mapInquiry(data) : undefined
        },
        enabled: Boolean(id),
    })
}

/**
 * Record what happened with an inquiry.
 *
 * The primary action of an INTAKE queue is logging the conversation, not
 * approving an application. `admitted` is handled separately by
 * `useAdmitInquiry` because it creates a participant and requires a canonical
 * type the director sets by hand.
 */
export function useTriageInquiry() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: {
            id: string
            status?: InquiryStatus
            reviewNotes?: string | null
            reviewedBy?: string | null
            assignedReviewerId?: string | null
        }) => {
            const updates: Record<string, unknown> = {}
            if (input.status !== undefined) updates.status = input.status
            if (input.reviewNotes !== undefined)
                updates.review_notes = input.reviewNotes
            if (input.assignedReviewerId !== undefined)
                updates.assigned_reviewer_id = input.assignedReviewerId
            if (input.reviewedBy !== undefined) {
                updates.reviewed_by = input.reviewedBy
                updates.reviewed_at = new Date().toISOString()
            }

            const { error } = await supabase
                .from("inquiries")
                .update(updates)
                .eq("id", input.id)
            if (error) throw error
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["inquiries"] })
        },
    })
}

/**
 * Promote an inquiry to a participant, in ONE transaction.
 *
 * `derivedType` is REQUIRED and always supplied by the director. Nothing in this
 * codebase may infer it from the baptism answers: `catechumen` means UNBAPTIZED,
 * a canonical determination made from evidence, and a doubtful baptism resolves
 * to `candidate` — never `catechumen`. (BACKLOG DOM-1, DOM-3)
 *
 * `rationale` is required too, so the reasoning survives the person who made it.
 */
export function useAdmitInquiry() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: {
            id: string
            derivedType: NonNullable<Participant["type"]>
            currentStageId: string
            rationale: string
            actorId?: string | null
        }) => {
            const { data, error } = await supabase.rpc("promote_inquiry", {
                p_inquiry_id: input.id,
                p_type: input.derivedType,
                p_current_stage_id: input.currentStageId,
                p_rationale: input.rationale,
                p_status: "active",
                p_actor_id: input.actorId ?? null,
            })
            if (error) throw error
            return data as string
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["inquiries"] })
            queryClient.invalidateQueries({ queryKey: ["participants"] })
        },
    })
}

/** Days an inquiry has been waiting. Drives the aging indicator. */
export function daysWaiting(inquiry: Inquiry): number {
    const ms = Date.now() - inquiry.createdAt.getTime()
    return Math.floor(ms / (1000 * 60 * 60 * 24))
}
