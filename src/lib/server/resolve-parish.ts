import { createServerFn } from "@tanstack/react-start"
import { getRequestHeader } from "@tanstack/react-start/server"
import { getSupabaseAdmin } from "@/lib/supabase-admin"

/**
 * Which parish is this request for?
 *
 * The hostname is the tenant key: `stmichaelparish.candela.church` identifies
 * the parish by its subdomain label. That is a deliberate choice over a path
 * segment or a query string — a hostname cannot be edited into another tenant's
 * data by curiosity, and it gives each parish a URL that looks like theirs.
 *
 * ── This currently DEFAULTS, and the default has to go ──────────────────────
 *
 * An unresolvable host falls back to the single existing parish. With one
 * tenant that is correct and convenient: localhost, preview deployments, the
 * bare apex, and a not-yet-DNS'd subdomain all work.
 *
 * With two tenants it is a data leak. A typo'd or stale hostname would quietly
 * serve one parish's name, phone number and sign-up form to someone who meant
 * the other — and, worse, file their inquiry against the wrong parish. The
 * fallback must become a 404 before a second parish exists. BACKLOG CAP-11.
 *
 * ── Why service-role ────────────────────────────────────────────────────────
 *
 * This runs for anonymous visitors, and `anon` holds zero grants on `parishes`
 * after SEC-4 — correctly, since the table is not public data. The read is
 * narrow by construction: one row, selected by an exact subdomain match, and
 * only the fields the public page renders. It never returns a row the caller
 * chose by id.
 */

export type PublicParish = {
    id: string
    name: string
    subdomain: string | null
    phone: string | null
    address: string | null
    city: string | null
    state: string | null
    zip: string | null
}

/**
 * The label in front of the registrable domain.
 *
 * Deliberately conservative: anything that is not a clean three-label host
 * returns null and lets the caller fall back. `localhost`, `127.0.0.1`,
 * `*.vercel.app` preview URLs and the bare apex all land there, and each of
 * those SHOULD fall back rather than 404 during development.
 */
export function subdomainFromHost(host: string | null): string | null {
    if (!host) return null
    const hostname = host.split(":")[0].toLowerCase()

    if (hostname === "localhost" || hostname.endsWith(".localhost")) return null
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return null
    // Preview deployments are <project>-<hash>.vercel.app — the first label is
    // a build id, not a tenant.
    if (hostname.endsWith(".vercel.app")) return null

    const labels = hostname.split(".")
    if (labels.length < 3) return null // apex or www-less two-label host

    const label = labels[0]
    if (label === "www") return null
    if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) return null
    return label
}

async function loadParish(subdomain: string | null): Promise<PublicParish> {
    const db = getSupabaseAdmin()
    const columns = "id, name, subdomain, phone, address, city, state, zip"

    if (subdomain) {
        const { data } = await db
            .from("parishes")
            .select(columns)
            .eq("subdomain", subdomain)
            .maybeSingle()
        if (data) return data as PublicParish
    }

    // TODO(CAP-11): remove this fallback before a second parish exists. Until
    // then it is what makes localhost and previews work.
    const { data: fallback } = await db
        .from("parishes")
        .select(columns)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle()

    if (!fallback) throw new Error("no parish row exists")
    return fallback as PublicParish
}

export const resolveParish = createServerFn({ method: "GET" }).handler(
    async (): Promise<PublicParish> => {
        const host = getRequestHeader("host") ?? null
        return loadParish(subdomainFromHost(host))
    },
)
