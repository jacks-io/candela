import { supabase } from "./supabase"

/**
 * Resolves any "unmarked" attendance records to "absent" for sessions
 * whose date has passed. Single RPC call — the Postgres function handles
 * the join so we don't fetch anything client-side.
 */
export async function resolveUnmarkedAttendance() {
    await supabase.rpc("resolve_unmarked_attendance")
}
