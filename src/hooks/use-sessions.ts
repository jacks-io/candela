import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { supabase } from "@/lib/supabase"
import type {
    Attendance,
    AttendanceWithParticipant,
    Participant,
    Profile,
    SessionInput,
    SessionWithRelations,
} from "@/lib/types"

const SESSION_SELECT =
    "*, catechist:profiles!catechist_id(*), creator:profiles!created_by(full_name)"

export function useSessions(cohortId?: string) {
    return useQuery({
        queryKey: ["sessions", { cohortId }],
        queryFn: async (): Promise<SessionWithRelations[]> => {
            let query = supabase
                .from("sessions")
                .select(SESSION_SELECT)
                .order("date", { ascending: false })
            if (cohortId) {
                query = query.eq("cohort_id", cohortId)
            }
            const { data, error } = await query
            if (error) throw error
            return (data ?? []).map(mapSessionWithRelations)
        },
    })
}

export function useSession(id: string) {
    return useQuery({
        queryKey: ["sessions", id],
        queryFn: async (): Promise<SessionWithRelations | undefined> => {
            const { data, error } = await supabase
                .from("sessions")
                .select(SESSION_SELECT)
                .eq("id", id)
                .single()
            if (error) throw error
            return data ? mapSessionWithRelations(data) : undefined
        },
    })
}

export function useSessionAttendance(sessionId: string) {
    return useQuery({
        queryKey: ["sessions", sessionId, "attendance"],
        queryFn: async (): Promise<AttendanceWithParticipant[]> => {
            const { data, error } = await supabase
                .from("attendance")
                .select("*, participants(*)")
                .eq("session_id", sessionId)
                .order("created_at")
            if (error) throw error
            return (data ?? []).map((row: Record<string, unknown>) => ({
                id: row.id as string,
                sessionId: row.session_id as string,
                participantId: row.participant_id as string,
                status: row.status as Attendance["status"],
                notes: (row.notes as string) ?? null,
                createdAt: new Date(row.created_at as string),
                participant: mapParticipantRow(
                    row.participants as Record<string, unknown>,
                ),
            }))
        },
    })
}

export function useAllAttendance(cohortId?: string) {
    return useQuery({
        queryKey: ["attendance", { cohortId }],
        queryFn: async (): Promise<Attendance[]> => {
            let query = supabase
                .from("attendance")
                .select("*, sessions!inner(cohort_id)")
                .order("created_at", { ascending: false })
            if (cohortId) {
                query = query.eq("sessions.cohort_id", cohortId)
            }
            const { data, error } = await query
            if (error) throw error
            return (data ?? []).map((row: Record<string, unknown>) => ({
                id: row.id as string,
                sessionId: row.session_id as string,
                participantId: row.participant_id as string,
                status: row.status as Attendance["status"],
                notes: (row.notes as string) ?? null,
                createdAt: new Date(row.created_at as string),
            }))
        },
    })
}

export function useCreateSession() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (
            input: SessionInput,
        ): Promise<SessionWithRelations> => {
            const { data, error } = await supabase
                .from("sessions")
                .insert({
                    date: input.date,
                    topic: input.topic,
                    catechist_id: input.catechistId,
                    parish_id: input.parishId,
                    cohort_id: input.cohortId,
                    notes: input.notes,
                    created_by: input.createdBy,
                })
                .select(SESSION_SELECT)
                .single()
            if (error) throw error
            return mapSessionWithRelations(data)
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["sessions"] })
        },
    })
}

export function useUpdateSession() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({
            id,
            ...input
        }: Partial<SessionInput> & {
            id: string
        }): Promise<SessionWithRelations> => {
            const updates: Record<string, unknown> = {}
            if (input.date !== undefined) updates.date = input.date
            if (input.topic !== undefined) updates.topic = input.topic
            if (input.catechistId !== undefined)
                updates.catechist_id = input.catechistId
            if (input.notes !== undefined) updates.notes = input.notes
            updates.updated_at = new Date().toISOString()

            const { data, error } = await supabase
                .from("sessions")
                .update(updates)
                .eq("id", id)
                .select(SESSION_SELECT)
                .single()
            if (error) throw error
            return mapSessionWithRelations(data)
        },
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({
                queryKey: ["sessions", variables.id],
            })
            queryClient.invalidateQueries({ queryKey: ["sessions"] })
        },
    })
}

export function useUpdateAttendance() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({
            sessionId,
            records,
        }: {
            sessionId: string
            records: Array<{
                participantId: string
                status: Attendance["status"]
            }>
        }) => {
            // Replace ONLY the participants in this payload.
            //
            // This previously deleted every row for the session and re-inserted
            // from client state, so any participant the caller did not know
            // about was silently erased — a walk-in registered after the page
            // loaded, or a mark saved by a second device. Scoping the delete to
            // the submitted participant ids removes that whole class of loss.
            // (BACKLOG DATA-1, DATA-2, DATA-5)
            //
            // Still not atomic. A true upsert needs
            // UNIQUE(session_id, participant_id), which does not exist yet —
            // see docs/features/public-signup/MIGRATION-RUNBOOK.md.
            if (records.length === 0) return records

            const participantIds = records.map((r) => r.participantId)

            const { error: deleteError } = await supabase
                .from("attendance")
                .delete()
                .eq("session_id", sessionId)
                .in("participant_id", participantIds)
            if (deleteError) throw deleteError

            const { error: insertError } = await supabase
                .from("attendance")
                .insert(
                    records.map((r) => ({
                        session_id: sessionId,
                        participant_id: r.participantId,
                        status: r.status,
                    })),
                )
            if (insertError) throw insertError

            return records
        },
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({
                queryKey: ["sessions", variables.sessionId, "attendance"],
            })
            queryClient.invalidateQueries({ queryKey: ["attendance"] })
        },
    })
}

/**
 * Mark ONE participant's attendance for a session, inserting the row if it does
 * not exist yet. Touches no other participant.
 *
 * This is what the kiosk must use. It previously rebuilt the entire roster on
 * every check-in and wrote "unmarked" for anyone not in its local checked-in
 * set — which it seeded from `present` rows only. The result was that every
 * kiosk tap silently reset every catechist-entered absent/excused mark for that
 * session, and erased pending walk-ins outright. (BACKLOG DATA-1, DATA-5)
 */
export function useMarkAttendance() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({
            sessionId,
            participantId,
            status,
        }: {
            sessionId: string
            participantId: string
            status: Attendance["status"]
        }) => {
            const { data: existing, error: findError } = await supabase
                .from("attendance")
                .select("id")
                .eq("session_id", sessionId)
                .eq("participant_id", participantId)
                .maybeSingle()
            if (findError) throw findError

            if (existing?.id) {
                const { error } = await supabase
                    .from("attendance")
                    .update({ status })
                    .eq("id", existing.id)
                if (error) throw error
            } else {
                const { error } = await supabase.from("attendance").insert({
                    session_id: sessionId,
                    participant_id: participantId,
                    status,
                })
                if (error) throw error
            }
        },
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({
                queryKey: ["sessions", variables.sessionId, "attendance"],
            })
            queryClient.invalidateQueries({ queryKey: ["attendance"] })
        },
    })
}

export function useUpdateSingleAttendance() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({
            id,
            status,
        }: {
            id: string
            sessionId: string
            participantId: string
            status: Attendance["status"]
        }) => {
            const { error } = await supabase
                .from("attendance")
                .update({ status })
                .eq("id", id)
            if (error) throw error
        },
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({
                queryKey: ["sessions", variables.sessionId, "attendance"],
            })
            queryClient.invalidateQueries({
                queryKey: [
                    "participants",
                    variables.participantId,
                    "attendance",
                ],
            })
            queryClient.invalidateQueries({ queryKey: ["attendance"] })
        },
    })
}

// ============================================================================
// Mappers
// ============================================================================

function mapSessionWithRelations(
    row: Record<string, unknown>,
): SessionWithRelations {
    const catechistRow = row.catechist as Record<string, unknown> | null
    const creatorRow = row.creator as Record<string, unknown> | null
    return {
        id: row.id as string,
        date: row.date as string,
        topic: row.topic as string,
        catechistId: (row.catechist_id as string) ?? null,
        parishId: row.parish_id as string,
        cohortId: (row.cohort_id as string) ?? null,
        notes: (row.notes as string) ?? null,
        createdBy: (row.created_by as string) ?? null,
        createdAt: new Date(row.created_at as string),
        updatedAt: row.updated_at ? new Date(row.updated_at as string) : null,
        createdByName: (creatorRow?.full_name as string) ?? null,
        catechist: catechistRow
            ? {
                  id: catechistRow.id as string,
                  email: catechistRow.email as string,
                  fullName: catechistRow.full_name as string,
                  role: catechistRow.role as Profile["role"],
                  parishId: catechistRow.parish_id as string,
                  createdAt: new Date(catechistRow.created_at as string),
              }
            : null,
    }
}

function mapParticipantRow(row: Record<string, unknown>): Participant {
    return {
        id: row.id as string,
        firstName: row.first_name as string,
        lastName: row.last_name as string,
        email: (row.email as string) ?? null,
        phone: (row.phone as string) ?? null,
        address: (row.address as string) ?? null,
        city: (row.city as string) ?? null,
        state: (row.state as string) ?? null,
        zip: (row.zip as string) ?? null,
        dateOfBirth: (row.date_of_birth as string) ?? null,
        type: row.type as Participant["type"],
        currentStageId: row.current_stage_id as string,
        status: row.status as Participant["status"],
        denominationOfOrigin: (row.denomination_of_origin as string) ?? null,
        cohortYear: row.cohort_year as string,
        sponsorId: (row.sponsor_id as string) ?? null,
        parishId: row.parish_id as string,
        notes: (row.notes as string) ?? null,
        createdBy: (row.created_by as string) ?? null,
        // These three were added to the schema but never to this mapper, so any
        // participant read through a session query silently lost them.
        marriageStatus:
            (row.marriage_status as Participant["marriageStatus"]) ?? null,
        interviewCompleted: (row.interview_completed as boolean) ?? false,
        birthCertificateProvided:
            (row.birth_certificate_provided as boolean) ?? false,
        createdAt: new Date(row.created_at as string),
        updatedAt: new Date((row.updated_at ?? row.created_at) as string),
    }
}
