import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { supabase } from "@/lib/supabase"

export function useRegisterWalkIn() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: {
            firstName: string
            lastName: string
            email?: string
            type?: "catechumen" | "candidate" | "confirmation_candidate"
            parishId: string
            currentStageId: string
            cohortYear: string
        }) => {
            const { data, error } = await supabase
                .from("participants")
                .insert({
                    first_name: input.firstName,
                    last_name: input.lastName,
                    email: input.email || null,
                    type: input.type ?? "catechumen",
                    status: "pending",
                    current_stage_id: input.currentStageId,
                    cohort_year: input.cohortYear,
                    parish_id: input.parishId,
                })
                .select()
                .single()
            if (error) throw error
            return data
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["participants"] })
            queryClient.invalidateQueries({ queryKey: ["pending-count"] })
        },
    })
}

export function usePendingCount(cohortName?: string) {
    return useQuery({
        queryKey: ["pending-count", { cohortName }],
        queryFn: async () => {
            let query = supabase
                .from("participants")
                .select("*", { head: true, count: "exact" })
                .eq("status", "pending")
            if (cohortName) {
                query = query.eq("cohort_year", cohortName)
            }
            const { count, error } = await query
            if (error) throw error
            return count ?? 0
        },
        refetchInterval: 30000,
    })
}
