import { useQuery } from "@tanstack/react-query"
import { generateLiturgicalMap } from "@/lib/liturgical"
import type { LiturgicalDay } from "@/lib/liturgical"

export function useLiturgicalCalendar(year: number) {
    return useQuery<Map<string, LiturgicalDay[]>>({
        queryKey: ["liturgical-calendar", year],
        queryFn: () => generateLiturgicalMap(year),
        staleTime: Number.POSITIVE_INFINITY,
        gcTime: 1000 * 60 * 60, // 1 hour
    })
}
