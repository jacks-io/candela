import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { supabase } from "@/lib/supabase"
import type { Parish } from "@/lib/types"

export function useParish(parishId: string | undefined) {
    return useQuery({
        queryKey: ["parish", parishId],
        enabled: !!parishId,
        queryFn: async (): Promise<Parish> => {
            const { data, error } = await supabase
                .from("parishes")
                .select("*")
                .eq("id", parishId!)
                .single()
            if (error) throw error
            return mapParish(data)
        },
    })
}

export function useUpdateParish() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({
            id,
            ...input
        }: {
            id: string
            name?: string
            address?: string | null
            city?: string | null
            state?: string | null
            zip?: string | null
            phone?: string | null
            kioskPin?: string
            kioskTimeoutMs?: number
        }) => {
            const updates: Record<string, unknown> = {}
            if (input.name !== undefined) updates.name = input.name
            if (input.address !== undefined) updates.address = input.address
            if (input.city !== undefined) updates.city = input.city
            if (input.state !== undefined) updates.state = input.state
            if (input.zip !== undefined) updates.zip = input.zip
            if (input.phone !== undefined) updates.phone = input.phone
            if (input.kioskPin !== undefined) updates.kiosk_pin = input.kioskPin
            if (input.kioskTimeoutMs !== undefined)
                updates.kiosk_timeout_ms = input.kioskTimeoutMs

            const { data, error } = await supabase
                .from("parishes")
                .update(updates)
                .eq("id", id)
                .select()
                .single()
            if (error) throw error
            return mapParish(data)
        },
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({
                queryKey: ["parish", variables.id],
            })
        },
    })
}

function mapParish(row: Record<string, unknown>): Parish {
    return {
        id: row.id as string,
        name: row.name as string,
        address: (row.address as string) ?? null,
        city: (row.city as string) ?? null,
        state: (row.state as string) ?? null,
        zip: (row.zip as string) ?? null,
        phone: (row.phone as string) ?? null,
        kioskPin: row.kiosk_pin as string,
        kioskTimeoutMs: row.kiosk_timeout_ms as number,
        defaultReviewerId: (row.default_reviewer_id as string) ?? null,
        createdAt: new Date(row.created_at as string),
    }
}
