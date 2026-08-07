import { useQuery } from "@tanstack/react-query"
import { supabase } from "@/lib/supabase"
import type { Profile } from "@/lib/types"

function mapProfile(row: Record<string, unknown>): Profile {
    return {
        id: row.id as string,
        email: row.email as string,
        fullName: row.full_name as string,
        role: row.role as Profile["role"],
        parishId: row.parish_id as string,
        createdAt: new Date(row.created_at as string),
    }
}

export function useTeam(parishId: string | undefined) {
    return useQuery({
        queryKey: ["team", parishId],
        enabled: !!parishId,
        queryFn: async (): Promise<Profile[]> => {
            const { data, error } = await supabase
                .from("profiles")
                .select("*")
                .eq("parish_id", parishId!)
                .order("created_at", { ascending: true })
            if (error) throw error
            return (data ?? []).map(mapProfile)
        },
    })
}
