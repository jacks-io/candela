import "@tanstack/react-start/server-only"
import { createClient } from "@supabase/supabase-js"

export const supabaseAdmin = createClient(
	process.env.VITE_SUPABASE_URL!,
	process.env.SUPABASE_SERVICE_ROLE_KEY!,
	{ auth: { autoRefreshToken: false, persistSession: false } },
)
