import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { supabase } from "@/lib/supabase"
import type { Cohort } from "@/lib/types"

function mapCohort(row: Record<string, unknown>): Cohort {
    return {
        id: row.id as string,
        name: row.name as string,
        isActive: row.is_active as boolean,
        parishId: row.parish_id as string,
        createdAt: new Date(row.created_at as string),
        // Enrollment is deliberately orthogonal to `isActive`: sign-ups are for
        // an UPCOMING cohort, which is not the one currently running. Defaults
        // are applied here so rows written before the migration still map.
        enrollmentState:
            (row.enrollment_state as Cohort["enrollmentState"]) ?? "draft",
        signupOpensAt: row.signup_opens_at
            ? new Date(row.signup_opens_at as string)
            : null,
        signupClosesAt: row.signup_closes_at
            ? new Date(row.signup_closes_at as string)
            : null,
    }
}

export function useCohorts() {
    return useQuery({
        queryKey: ["cohorts"],
        queryFn: async (): Promise<Cohort[]> => {
            const { data, error } = await supabase
                .from("cohorts")
                .select("*")
                .order("name", { ascending: false })
            if (error) throw error
            return (data ?? []).map(mapCohort)
        },
    })
}

export function useCreateCohort() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: {
            name: string
            parishId: string
            isActive: boolean
        }) => {
            // Deactivate all others when creating an active cohort
            if (input.isActive) {
                const { error: deactivateError } = await supabase
                    .from("cohorts")
                    .update({ is_active: false })
                    .eq("parish_id", input.parishId)
                    .eq("is_active", true)
                if (deactivateError) throw deactivateError
            }
            const { data, error } = await supabase
                .from("cohorts")
                .insert({
                    name: input.name,
                    parish_id: input.parishId,
                    is_active: input.isActive,
                })
                .select()
                .single()
            if (error) throw error
            return mapCohort(data)
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["cohorts"] })
        },
    })
}

export function useActivateCohort() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: { id: string; parishId: string }) => {
            // Deactivate all cohorts for this parish
            const { error: deactivateError } = await supabase
                .from("cohorts")
                .update({ is_active: false })
                .eq("parish_id", input.parishId)
                .eq("is_active", true)
            if (deactivateError) throw deactivateError

            // Activate the selected one
            const { error } = await supabase
                .from("cohorts")
                .update({ is_active: true })
                .eq("id", input.id)
            if (error) throw error
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["cohorts"] })
        },
    })
}

export function useDeleteCohort() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (id: string) => {
            const { error } = await supabase
                .from("cohorts")
                .delete()
                .eq("id", id)
            if (error) throw error
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["cohorts"] })
        },
    })
}
