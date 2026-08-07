import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { supabase } from "@/lib/supabase"
import type {
    Attendance,
    Participant,
    ParticipantInput,
    ParticipantWithRelations,
    Profile,
    SacramentReceived,
    Stage,
} from "@/lib/types"

/**
 * @param cohortYear  Filter to one cohort. Omitted = every participant in the
 *                    parish, which is correct for staff screens only.
 * @param options.enabled
 *   Pass `false` to fetch nothing. Callers that MUST be cohort-scoped have to
 *   fail closed: the kiosk previously passed `sessionCohort?.name`, and when a
 *   session had no cohort that became `undefined`, the filter below silently
 *   dropped, and every participant in the parish rendered full-screen on an
 *   unattended lobby tablet. (BACKLOG PRIV-1)
 */
export function useParticipants(
    cohortYear?: string,
    options?: { enabled?: boolean },
) {
    return useQuery({
        queryKey: ["participants", { cohortYear }],
        enabled: options?.enabled ?? true,
        queryFn: async (): Promise<ParticipantWithRelations[]> => {
            let query = supabase
                .from("participants")
                .select("*, stages!current_stage_id(*), sponsors(*)")
                .order("last_name")
            if (cohortYear) {
                query = query.eq("cohort_year", cohortYear)
            }
            const { data, error } = await query
            if (error) throw error
            return (data ?? []).map(mapParticipantWithRelations)
        },
    })
}

export function useParticipant(id: string) {
    return useQuery({
        queryKey: ["participants", id],
        queryFn: async (): Promise<ParticipantWithRelations | undefined> => {
            const { data, error } = await supabase
                .from("participants")
                .select(
                    "*, stages!current_stage_id(*), sponsors(*), profiles!created_by(full_name)",
                )
                .eq("id", id)
                .single()
            if (error) throw error
            return data ? mapParticipantWithRelations(data) : undefined
        },
    })
}

export function useParticipantTransitions(participantId: string) {
    return useQuery({
        queryKey: ["participants", participantId, "transitions"],
        queryFn: async () => {
            const { data, error } = await supabase
                .from("stage_transitions")
                .select(
                    "*, from_stage:stages!from_stage_id(*), to_stage:stages!to_stage_id(*), recorded_by_profile:profiles!recorded_by(*)",
                )
                .eq("participant_id", participantId)
                .order("date", { ascending: false })
            if (error) throw error
            return (data ?? []).map((row: Record<string, unknown>) => ({
                id: row.id as string,
                participantId: row.participant_id as string,
                fromStageId: (row.from_stage_id as string) ?? null,
                toStageId: row.to_stage_id as string,
                date: row.date as string,
                riteName: (row.rite_name as string) ?? null,
                recordedBy: row.recorded_by as string,
                notes: (row.notes as string) ?? null,
                createdAt: new Date(row.created_at as string),
                fromStage: row.from_stage
                    ? mapStageRow(row.from_stage as Record<string, unknown>)
                    : null,
                toStage: mapStageRow(row.to_stage as Record<string, unknown>),
                recordedByProfile: mapProfileRow(
                    row.recorded_by_profile as Record<string, unknown>,
                ),
            }))
        },
    })
}

export function useParticipantSacraments(participantId: string) {
    return useQuery({
        queryKey: ["participants", participantId, "sacraments"],
        queryFn: async () => {
            const { data, error } = await supabase
                .from("sacraments_received")
                .select("*")
                .eq("participant_id", participantId)
                .order("date_received")
            if (error) throw error
            return (data ?? []).map((row: Record<string, unknown>) => ({
                id: row.id as string,
                participantId: row.participant_id as string,
                sacramentType:
                    row.sacrament_type as SacramentReceived["sacramentType"],
                dateReceived: row.date_received as string,
                location: row.location as string,
                minister: row.minister as string,
                notes: (row.notes as string) ?? null,
                proofProvided: (row.proof_provided as boolean) ?? false,
                createdBy: (row.created_by as string) ?? null,
                createdAt: new Date(row.created_at as string),
            }))
        },
    })
}

export function useParticipantAttendance(participantId: string) {
    return useQuery({
        queryKey: ["participants", participantId, "attendance"],
        queryFn: async () => {
            const { data, error } = await supabase
                .from("attendance")
                .select("*, sessions(*)")
                .eq("participant_id", participantId)
                .order("created_at", { ascending: false })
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

export function useCreateParticipant() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: ParticipantInput): Promise<Participant> => {
            const { data, error } = await supabase
                .from("participants")
                .insert({
                    first_name: input.firstName,
                    last_name: input.lastName,
                    email: input.email,
                    phone: input.phone,
                    address: input.address,
                    city: input.city,
                    state: input.state,
                    zip: input.zip,
                    date_of_birth: input.dateOfBirth,
                    type: input.type,
                    current_stage_id: input.currentStageId,
                    status: input.status,
                    denomination_of_origin: input.denominationOfOrigin,
                    cohort_year: input.cohortYear,
                    sponsor_id: input.sponsorId,
                    parish_id: input.parishId,
                    notes: input.notes,
                    marriage_status: input.marriageStatus,
                    interview_completed: input.interviewCompleted,
                    birth_certificate_provided: input.birthCertificateProvided,
                    created_by: input.createdBy,
                })
                .select("*, stages!current_stage_id(*), sponsors(*)")
                .single()
            if (error) throw error
            return mapParticipant(data)
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["participants"] })
            queryClient.invalidateQueries({ queryKey: ["stages", "counts"] })
        },
    })
}

export function useUpdateParticipant() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({
            id,
            ...input
        }: Partial<ParticipantInput> & {
            id: string
        }): Promise<Participant> => {
            const updates: Record<string, unknown> = {}
            if (input.firstName !== undefined)
                updates.first_name = input.firstName
            if (input.lastName !== undefined) updates.last_name = input.lastName
            if (input.email !== undefined) updates.email = input.email
            if (input.phone !== undefined) updates.phone = input.phone
            if (input.address !== undefined) updates.address = input.address
            if (input.city !== undefined) updates.city = input.city
            if (input.state !== undefined) updates.state = input.state
            if (input.zip !== undefined) updates.zip = input.zip
            if (input.status !== undefined) updates.status = input.status
            if (input.currentStageId !== undefined)
                updates.current_stage_id = input.currentStageId
            if (input.sponsorId !== undefined)
                updates.sponsor_id = input.sponsorId
            if (input.notes !== undefined) updates.notes = input.notes
            if (input.cohortYear !== undefined)
                updates.cohort_year = input.cohortYear
            if (input.dateOfBirth !== undefined)
                updates.date_of_birth = input.dateOfBirth
            if (input.type !== undefined) updates.type = input.type
            if (input.denominationOfOrigin !== undefined)
                updates.denomination_of_origin = input.denominationOfOrigin
            if (input.marriageStatus !== undefined)
                updates.marriage_status = input.marriageStatus
            if (input.interviewCompleted !== undefined)
                updates.interview_completed = input.interviewCompleted
            if (input.birthCertificateProvided !== undefined)
                updates.birth_certificate_provided =
                    input.birthCertificateProvided
            updates.updated_at = new Date().toISOString()

            const { data, error } = await supabase
                .from("participants")
                .update(updates)
                .eq("id", id)
                .select()
                .single()
            if (error) throw error
            return mapParticipant(data)
        },
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({
                queryKey: ["participants", variables.id],
            })
            queryClient.invalidateQueries({ queryKey: ["participants"] })
            // Also refresh sponsor assignment lists
            if ("sponsorId" in variables) {
                queryClient.invalidateQueries({
                    queryKey: ["participants", "sponsor"],
                })
            }
            // Refresh pending count when status changes (banner + sidebar badge)
            if ("status" in variables) {
                queryClient.invalidateQueries({
                    queryKey: ["pending-count"],
                })
            }
        },
    })
}

export function useDeleteParticipant() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (id: string) => {
            // Delete related records first
            await supabase.from("attendance").delete().eq("participant_id", id)
            await supabase
                .from("stage_transitions")
                .delete()
                .eq("participant_id", id)
            await supabase
                .from("sacraments_received")
                .delete()
                .eq("participant_id", id)

            const { error } = await supabase
                .from("participants")
                .delete()
                .eq("id", id)
            if (error) throw error
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["participants"] })
            queryClient.invalidateQueries({ queryKey: ["stages", "counts"] })
            queryClient.invalidateQueries({ queryKey: ["attendance"] })
        },
    })
}

export function useRecentTransitions(limit = 10, cohortName?: string) {
    return useQuery({
        queryKey: ["transitions", "recent", limit, { cohortName }],
        queryFn: async () => {
            let query = supabase
                .from("stage_transitions")
                .select(
                    `*, from_stage:stages!from_stage_id(*), to_stage:stages!to_stage_id(*), recorded_by_profile:profiles!recorded_by(*)${cohortName ? ", participants!inner(cohort_year)" : ""}`,
                )
                .order("date", { ascending: false })
                .limit(limit)
            if (cohortName) {
                query = query.eq("participants.cohort_year", cohortName)
            }
            const { data, error } = await query
            if (error) throw error
            // The select string is built conditionally, so PostgREST's static
            // parser cannot infer a row type and yields ParserError. The rows
            // are hand-mapped below, so widen deliberately.
            const rows = (data ?? []) as unknown as Record<string, unknown>[]
            return rows.map((row) => ({
                id: row.id as string,
                participantId: row.participant_id as string,
                fromStageId: (row.from_stage_id as string) ?? null,
                toStageId: row.to_stage_id as string,
                date: row.date as string,
                riteName: (row.rite_name as string) ?? null,
                recordedBy: row.recorded_by as string,
                notes: (row.notes as string) ?? null,
                createdAt: new Date(row.created_at as string),
                fromStage: row.from_stage
                    ? mapStageRow(row.from_stage as Record<string, unknown>)
                    : null,
                toStage: mapStageRow(row.to_stage as Record<string, unknown>),
                recordedByProfile: mapProfileRow(
                    row.recorded_by_profile as Record<string, unknown>,
                ),
            }))
        },
    })
}

export function useRecordTransition() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: {
            participantId: string
            fromStageId: string | null
            toStageId: string
            date: string
            riteName: string | null
            recordedBy: string
            notes: string | null
        }) => {
            // Insert transition record
            const { error: transitionError } = await supabase
                .from("stage_transitions")
                .insert({
                    participant_id: input.participantId,
                    from_stage_id: input.fromStageId,
                    to_stage_id: input.toStageId,
                    date: input.date,
                    rite_name: input.riteName,
                    recorded_by: input.recordedBy,
                    notes: input.notes,
                })
            if (transitionError) throw transitionError

            // Update participant's current stage
            const { error: updateError } = await supabase
                .from("participants")
                .update({ current_stage_id: input.toStageId })
                .eq("id", input.participantId)
            if (updateError) throw updateError
        },
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({
                queryKey: [
                    "participants",
                    variables.participantId,
                    "transitions",
                ],
            })
            queryClient.invalidateQueries({
                queryKey: ["participants", variables.participantId],
            })
            queryClient.invalidateQueries({ queryKey: ["participants"] })
            queryClient.invalidateQueries({ queryKey: ["transitions"] })
            queryClient.invalidateQueries({ queryKey: ["stages", "counts"] })
        },
    })
}

export function useCreateSacrament() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: {
            participantId: string
            sacramentType: SacramentReceived["sacramentType"]
            dateReceived: string
            location: string
            minister: string
            notes: string | null
            proofProvided?: boolean
            createdBy?: string | null
        }) => {
            const { error } = await supabase
                .from("sacraments_received")
                .insert({
                    participant_id: input.participantId,
                    sacrament_type: input.sacramentType,
                    date_received: input.dateReceived,
                    location: input.location,
                    minister: input.minister,
                    notes: input.notes,
                    proof_provided: input.proofProvided ?? false,
                    created_by: input.createdBy,
                })
            if (error) throw error
        },
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({
                queryKey: [
                    "participants",
                    variables.participantId,
                    "sacraments",
                ],
            })
        },
    })
}

export function useUpdateSacrament() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({
            id,
            participantId,
            ...input
        }: {
            id: string
            participantId: string
            sacramentType?: SacramentReceived["sacramentType"]
            dateReceived?: string
            location?: string
            minister?: string
            notes?: string | null
            proofProvided?: boolean
        }) => {
            const updates: Record<string, unknown> = {}
            if (input.sacramentType !== undefined)
                updates.sacrament_type = input.sacramentType
            if (input.dateReceived !== undefined)
                updates.date_received = input.dateReceived
            if (input.location !== undefined) updates.location = input.location
            if (input.minister !== undefined) updates.minister = input.minister
            if (input.notes !== undefined) updates.notes = input.notes
            if (input.proofProvided !== undefined)
                updates.proof_provided = input.proofProvided

            const { error } = await supabase
                .from("sacraments_received")
                .update(updates)
                .eq("id", id)
            if (error) throw error
        },
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({
                queryKey: [
                    "participants",
                    variables.participantId,
                    "sacraments",
                ],
            })
        },
    })
}

export function useDeleteSacrament() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: { id: string; participantId: string }) => {
            const { error } = await supabase
                .from("sacraments_received")
                .delete()
                .eq("id", input.id)
            if (error) throw error
        },
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({
                queryKey: [
                    "participants",
                    variables.participantId,
                    "sacraments",
                ],
            })
        },
    })
}

export function useRecentSacraments(limit = 10) {
    return useQuery({
        queryKey: ["sacraments", "recent", limit],
        queryFn: async () => {
            const { data, error } = await supabase
                .from("sacraments_received")
                .select(
                    "*, participants!inner(first_name, last_name, cohort_year), profiles!created_by(full_name)",
                )
                .order("created_at", { ascending: false })
                .limit(limit)
            if (error) throw error
            return (data ?? []).map((row: Record<string, unknown>) => {
                const p = row.participants as Record<string, unknown>
                const profile = row.profiles as Record<string, unknown> | null
                return {
                    id: row.id as string,
                    participantId: row.participant_id as string,
                    participantName: `${p.first_name} ${p.last_name}`,
                    cohortYear: p.cohort_year as string,
                    sacramentType: row.sacrament_type as string,
                    dateReceived: row.date_received as string,
                    createdByName: (profile?.full_name as string) ?? null,
                    createdAt: new Date(row.created_at as string),
                }
            })
        },
    })
}

export function useParticipantsBySponsor(sponsorId: string) {
    return useQuery({
        queryKey: ["participants", "sponsor", sponsorId],
        queryFn: async () => {
            const { data, error } = await supabase
                .from("participants")
                .select("*")
                .eq("sponsor_id", sponsorId)
                .order("last_name")
            if (error) throw error
            return (data ?? []).map(mapParticipant)
        },
    })
}

// ============================================================================
// Mappers
// ============================================================================

function mapStageRow(row: Record<string, unknown>) {
    return {
        id: row.id as string,
        name: row.name as string,
        displayName: row.display_name as string,
        sortOrder: row.sort_order as number,
        isDefault: row.is_default as boolean,
        track: (row.track as string as Stage["track"]) ?? "ocia",
        parishId: row.parish_id as string,
        createdAt: new Date(row.created_at as string),
    }
}

function mapProfileRow(row: Record<string, unknown>) {
    return {
        id: row.id as string,
        email: row.email as string,
        fullName: row.full_name as string,
        role: row.role as Profile["role"],
        parishId: row.parish_id as string,
        createdAt: new Date(row.created_at as string),
    }
}

function mapParticipant(row: Record<string, unknown>): Participant {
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
        marriageStatus:
            (row.marriage_status as Participant["marriageStatus"]) ?? null,
        interviewCompleted: (row.interview_completed as boolean) ?? false,
        birthCertificateProvided:
            (row.birth_certificate_provided as boolean) ?? false,
        createdBy: (row.created_by as string) ?? null,
        createdAt: new Date(row.created_at as string),
        updatedAt: new Date((row.updated_at ?? row.created_at) as string),
    }
}

function mapParticipantWithRelations(
    row: Record<string, unknown>,
): ParticipantWithRelations {
    const participant = mapParticipant(row)
    const stageRow = row.stages as Record<string, unknown> | null
    const sponsorRow = row.sponsors as Record<string, unknown> | null
    const creatorRow = row.profiles as Record<string, unknown> | null
    return {
        ...participant,
        createdByName: (creatorRow?.full_name as string) ?? null,
        currentStage: stageRow
            ? mapStageRow(stageRow)
            : {
                  id: "",
                  name: "",
                  displayName: "Unknown",
                  sortOrder: 0,
                  isDefault: false,
                  track: "ocia" as const,
                  parishId: "",
                  createdAt: new Date(),
              },
        sponsor: sponsorRow
            ? {
                  id: sponsorRow.id as string,
                  firstName: sponsorRow.first_name as string,
                  lastName: sponsorRow.last_name as string,
                  email: (sponsorRow.email as string) ?? null,
                  phone: (sponsorRow.phone as string) ?? null,
                  isParishMember: sponsorRow.is_parish_member as boolean,
                  parishId: sponsorRow.parish_id as string,
                  cohortId: (sponsorRow.cohort_id as string) ?? null,
                  notes: (sponsorRow.notes as string) ?? null,
                  createdBy: (sponsorRow.created_by as string) ?? null,
                  createdAt: new Date(sponsorRow.created_at as string),
                  updatedAt: sponsorRow.updated_at
                      ? new Date(sponsorRow.updated_at as string)
                      : null,
              }
            : null,
    }
}
