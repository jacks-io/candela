import "@tanstack/react-start/server-only"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"

/**
 * Service-role Supabase client. Server-only — this key bypasses RLS entirely.
 *
 * Every caller MUST authenticate the requesting user before using this.
 * See BACKLOG SEC-5: the existing callers do not yet do so.
 *
 * Initialization is lazy and the client is cached. Reading env at module load
 * crashed the whole server bundle on hosts where `VITE_`-prefixed variables are
 * build-time only, because `process.env.VITE_SUPABASE_URL!` was `undefined`.
 */
let client: SupabaseClient | null = null

export function getSupabaseAdmin(): SupabaseClient {
    if (client) return client

    // Prefer the server-only name; accept the VITE_ one as a local-dev fallback.
    const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

    const missing = [
        !url && "SUPABASE_URL (or VITE_SUPABASE_URL)",
        !serviceRoleKey && "SUPABASE_SERVICE_ROLE_KEY",
    ].filter(Boolean)

    if (missing.length > 0) {
        throw new Error(
            `supabase-admin: missing required server environment ${missing.join(" and ")}. ` +
                "These are server-only — never give the service-role key a VITE_ prefix.",
        )
    }

    client = createClient(url as string, serviceRoleKey as string, {
        auth: { autoRefreshToken: false, persistSession: false },
    })
    return client
}
