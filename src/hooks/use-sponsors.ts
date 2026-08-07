import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { supabase } from "@/lib/supabase"
import type { Sponsor, SponsorInput } from "@/lib/types"

export function useSponsors(cohortId?: string) {
    return useQuery({
        queryKey: ["sponsors", { cohortId }],
        queryFn: async (): Promise<Sponsor[]> => {
            let query = supabase.from("sponsors").select("*").order("last_name")
            if (cohortId) {
                query = query.eq("cohort_id", cohortId)
            }
            const { data, error } = await query
            if (error) throw error
            return (data ?? []).map(mapSponsor)
        },
    })
}

export function useSponsor(id: string) {
    return useQuery({
        queryKey: ["sponsors", id],
        queryFn: async (): Promise<
            (Sponsor & { createdByName?: string | null }) | undefined
        > => {
            const { data, error } = await supabase
                .from("sponsors")
                .select("*, profiles!created_by(full_name)")
                .eq("id", id)
                .single()
            if (error) throw error
            if (!data) return undefined
            const creatorRow = (data as Record<string, unknown>)
                .profiles as Record<string, unknown> | null
            return {
                ...mapSponsor(data),
                createdByName: (creatorRow?.full_name as string) ?? null,
            }
        },
    })
}

export function useCreateSponsor() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: SponsorInput): Promise<Sponsor> => {
            const { data, error } = await supabase
                .from("sponsors")
                .insert({
                    first_name: input.firstName,
                    last_name: input.lastName,
                    email: input.email,
                    phone: input.phone,
                    is_parish_member: input.isParishMember,
                    parish_id: input.parishId,
                    cohort_id: input.cohortId,
                    notes: input.notes,
                    created_by: input.createdBy,
                })
                .select()
                .single()
            if (error) throw error
            return mapSponsor(data)
        },
        onSuccess: () => {
            // Invalidate by PREFIX. This previously called
            // setQueryData(["sponsors"], …) — an EXACT key write — while
            // useSponsors reads ["sponsors", { cohortId }]. The new sponsor
            // landed in a cache entry nothing reads and nothing refetched, so a
            // director added a sponsor and watched it vanish. Update and delete
            // were already correct; only create was broken. (BACKLOG DB-3)
            queryClient.invalidateQueries({ queryKey: ["sponsors"] })
        },
    })
}

export function useUpdateSponsor() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({
            id,
            ...input
        }: Partial<SponsorInput> & { id: string }): Promise<Sponsor> => {
            const updates: Record<string, unknown> = {}
            if (input.firstName !== undefined)
                updates.first_name = input.firstName
            if (input.lastName !== undefined) updates.last_name = input.lastName
            if (input.email !== undefined) updates.email = input.email
            if (input.phone !== undefined) updates.phone = input.phone
            if (input.isParishMember !== undefined)
                updates.is_parish_member = input.isParishMember
            if (input.notes !== undefined) updates.notes = input.notes
            updates.updated_at = new Date().toISOString()

            const { data, error } = await supabase
                .from("sponsors")
                .update(updates)
                .eq("id", id)
                .select()
                .single()
            if (error) throw error
            return mapSponsor(data)
        },
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({
                queryKey: ["sponsors", variables.id],
            })
            queryClient.invalidateQueries({ queryKey: ["sponsors"] })
        },
    })
}

export function useDeleteSponsor() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (id: string) => {
            // Unassign any participants first
            await supabase
                .from("participants")
                .update({ sponsor_id: null })
                .eq("sponsor_id", id)

            const { error } = await supabase
                .from("sponsors")
                .delete()
                .eq("id", id)
            if (error) throw error
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["sponsors"] })
            queryClient.invalidateQueries({ queryKey: ["participants"] })
        },
    })
}

function mapSponsor(row: Record<string, unknown>): Sponsor {
    return {
        id: row.id as string,
        firstName: row.first_name as string,
        lastName: row.last_name as string,
        email: (row.email as string) ?? null,
        phone: (row.phone as string) ?? null,
        isParishMember: row.is_parish_member as boolean,
        parishId: row.parish_id as string,
        cohortId: (row.cohort_id as string) ?? null,
        notes: (row.notes as string) ?? null,
        createdBy: (row.created_by as string) ?? null,
        createdAt: new Date(row.created_at as string),
        updatedAt: row.updated_at ? new Date(row.updated_at as string) : null,
    }
}
