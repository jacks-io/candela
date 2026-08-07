import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { DEFAULT_STAGES } from "@/lib/default-stages"
import { supabase } from "@/lib/supabase"
import type { Stage } from "@/lib/types"

export function useStages() {
    return useQuery({
        queryKey: ["stages"],
        queryFn: async (): Promise<Stage[]> => {
            const { data, error } = await supabase
                .from("stages")
                .select("*")
                .order("sort_order")
            if (error) throw error
            return (data ?? []).map(mapStage)
        },
    })
}

export function useStageCounts(cohortYear?: string) {
    return useQuery({
        queryKey: ["stages", "counts", { cohortYear }],
        queryFn: async (): Promise<Record<string, number>> => {
            let query = supabase
                .from("participants")
                .select("current_stage_id")
                .eq("status", "active")
            if (cohortYear) {
                query = query.eq("cohort_year", cohortYear)
            }
            const { data, error } = await query
            if (error) throw error
            const counts: Record<string, number> = {}
            for (const row of data ?? []) {
                const id = row.current_stage_id
                counts[id] = (counts[id] ?? 0) + 1
            }
            return counts
        },
    })
}

type SaveStagesInput = {
    parishId: string
    stages: Array<{
        id: string
        displayName: string
        track: string
        isDefault: boolean
    }>
}

export function useSaveStages() {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: async ({
            parishId,
            stages: localStages,
        }: SaveStagesInput) => {
            // Fetch current DB stages for this parish
            const { data: dbRows, error: fetchErr } = await supabase
                .from("stages")
                .select("id")
                .eq("parish_id", parishId)
            if (fetchErr) throw fetchErr
            const dbIds = new Set((dbRows ?? []).map((r) => r.id))
            const localIds = new Set(localStages.map((s) => s.id))

            // IDs to delete: in DB but not in local state
            const toDelete = [...dbIds].filter((id) => !localIds.has(id))

            // Check deletion safety — participants and stage_transitions
            if (toDelete.length > 0) {
                const { data: refParticipants } = await supabase
                    .from("participants")
                    .select("id, current_stage_id")
                    .in("current_stage_id", toDelete)
                if (refParticipants && refParticipants.length > 0) {
                    const counts: Record<string, number> = {}
                    for (const p of refParticipants) {
                        counts[p.current_stage_id] =
                            (counts[p.current_stage_id] ?? 0) + 1
                    }
                    const details = Object.entries(counts)
                        .map(([id, n]) => {
                            const stage = localStages.find(
                                (s) => s.id === id,
                            ) ?? { displayName: id }
                            // Stage was removed from local, find name from DB
                            return `"${stage.displayName}" (${n} participant${n !== 1 ? "s" : ""})`
                        })
                        .join(", ")
                    throw new Error(
                        `Cannot delete stage with assigned participants: ${details}`,
                    )
                }

                const { data: refTransitions } = await supabase
                    .from("stage_transitions")
                    .select("id, from_stage_id, to_stage_id")
                    .or(
                        toDelete
                            .map(
                                (id) =>
                                    `from_stage_id.eq.${id},to_stage_id.eq.${id}`,
                            )
                            .join(","),
                    )
                if (refTransitions && refTransitions.length > 0) {
                    throw new Error(
                        `Cannot delete stages referenced by ${refTransitions.length} stage transition${refTransitions.length !== 1 ? "s" : ""}. Remove or reassign those transitions first.`,
                    )
                }
            }

            // Process updates & inserts by track to compute sort_order
            const byTrack: Record<string, typeof localStages> = {}
            for (const s of localStages) {
                if (!byTrack[s.track]) byTrack[s.track] = []
                byTrack[s.track].push(s)
            }

            for (const [, trackStages] of Object.entries(byTrack)) {
                for (let i = 0; i < trackStages.length; i++) {
                    const stage = trackStages[i]
                    const sortOrder = i + 1

                    if (stage.id.startsWith("custom-")) {
                        // Insert new stage
                        const slug = stage.displayName
                            .toLowerCase()
                            .replace(/[^a-z0-9]+/g, "_")
                            .replace(/^_|_$/g, "")
                        const { error: insertErr } = await supabase
                            .from("stages")
                            .insert({
                                name: slug || `custom_${Date.now()}`,
                                display_name: stage.displayName,
                                sort_order: sortOrder,
                                is_default: false,
                                track: stage.track,
                                parish_id: parishId,
                            })
                        if (insertErr) throw insertErr
                    } else {
                        // Update existing stage
                        const { error: updateErr } = await supabase
                            .from("stages")
                            .update({
                                display_name: stage.displayName,
                                sort_order: sortOrder,
                            })
                            .eq("id", stage.id)
                        if (updateErr) throw updateErr
                    }
                }
            }

            // Delete removed stages
            for (const id of toDelete) {
                const { error: delErr } = await supabase
                    .from("stages")
                    .delete()
                    .eq("id", id)
                if (delErr) throw delErr
            }
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["stages"] })
            queryClient.invalidateQueries({ queryKey: ["stages", "counts"] })
            queryClient.invalidateQueries({ queryKey: ["participants"] })
        },
    })
}

export function useRestoreDefaultStages() {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: async ({ parishId }: { parishId: string }) => {
            // Fetch all current stages
            const { data: dbRows, error: fetchErr } = await supabase
                .from("stages")
                .select("*")
                .eq("parish_id", parishId)
            if (fetchErr) throw fetchErr
            const dbStages = (dbRows ?? []).map(mapStage)

            const customStages = dbStages.filter((s) => !s.isDefault)
            const defaultStages = dbStages.filter((s) => s.isDefault)

            // For each track, find the first default stage to reassign participants to
            const firstDefaultByTrack: Record<string, string> = {}
            for (const def of DEFAULT_STAGES) {
                if (!firstDefaultByTrack[def.track]) {
                    // Find existing DB default for this track, or we'll create it
                    const existing = defaultStages.find(
                        (s) => s.name === def.name,
                    )
                    if (existing) {
                        firstDefaultByTrack[def.track] = existing.id
                    }
                }
            }

            // If some default stages are missing, insert them first so we can reassign
            for (const def of DEFAULT_STAGES) {
                const existing = defaultStages.find((s) => s.name === def.name)
                if (!existing) {
                    const { data: inserted, error: insertErr } = await supabase
                        .from("stages")
                        .insert({
                            name: def.name,
                            display_name: def.displayName,
                            sort_order: def.sortOrder,
                            is_default: true,
                            track: def.track,
                            parish_id: parishId,
                        })
                        .select("id")
                        .single()
                    if (insertErr) throw insertErr
                    if (!firstDefaultByTrack[def.track]) {
                        firstDefaultByTrack[def.track] = inserted.id
                    }
                }
            }

            // Reassign participants from custom stages to first default of their track
            for (const custom of customStages) {
                const targetId = firstDefaultByTrack[custom.track]
                if (targetId) {
                    await supabase
                        .from("participants")
                        .update({ current_stage_id: targetId })
                        .eq("current_stage_id", custom.id)
                }

                // Null out transition references
                await supabase
                    .from("stage_transitions")
                    .update({ from_stage_id: null })
                    .eq("from_stage_id", custom.id)

                // For to_stage_id (NOT NULL), reassign to target
                if (targetId) {
                    await supabase
                        .from("stage_transitions")
                        .update({ to_stage_id: targetId })
                        .eq("to_stage_id", custom.id)
                }

                // Delete the custom stage
                const { error: delErr } = await supabase
                    .from("stages")
                    .delete()
                    .eq("id", custom.id)
                if (delErr) throw delErr
            }

            // Reset display_name and sort_order for existing default stages
            for (const def of DEFAULT_STAGES) {
                await supabase
                    .from("stages")
                    .update({
                        display_name: def.displayName,
                        sort_order: def.sortOrder,
                    })
                    .eq("parish_id", parishId)
                    .eq("name", def.name)
            }
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["stages"] })
            queryClient.invalidateQueries({ queryKey: ["stages", "counts"] })
            queryClient.invalidateQueries({ queryKey: ["participants"] })
        },
    })
}

function mapStage(row: Record<string, unknown>): Stage {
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
