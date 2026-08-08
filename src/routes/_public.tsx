import { createFileRoute, Outlet, useMatches } from "@tanstack/react-router"
import { Narthex, NarthexColumn } from "@/components/public/narthex"
import { ErrorState } from "@/components/ui/error-state"
import { resolveLiturgicalColor } from "@/lib/liturgical-accent"
import { PARISH } from "@/lib/public-parish"
import { resolveParish } from "@/lib/server/resolve-parish"
import "@/lib/route-shell"

/**
 * The public layer.
 *
 * A PATHLESS layout route: the leading underscore means `_public` never appears
 * in a URL. `/becoming-catholic` lives here, not at `/_public/becoming-catholic`.
 *
 * Declaring the shell here rather than adding a path to `PUBLIC_ROUTES` in
 * `__root.tsx` means a route is public because IT SAYS SO, in its own file. The
 * root reads `staticData.shell` from the matched chain and returns above
 * `AuthProvider`, `SidebarProvider`, `AuthGuard` and `Header` — so nothing in
 * this subtree can mount app chrome, read an authenticated identity, or fire a
 * Supabase query. `ls src/routes/_public/` is the whole answer to "what is
 * publicly reachable".
 *
 * This layer makes NO network calls at all. The liturgical colour is pure
 * arithmetic in the loader, so it is resolved during SSR, serialised with the
 * route match, and correct on first paint with no flash and no hydration
 * mismatch. There is no `useQuery` anywhere beneath this route, which means
 * there is no cache to leak and no anon-key read to intercept.
 */
export const Route = createFileRoute("/_public")({
    staticData: { shell: "public" },
    // The hostname decides which parish this is. Resolved server-side so the
    // page is correct on first paint rather than flashing one parish's name and
    // swapping to another. Falls back to the only existing parish for
    // localhost, previews and the apex — a fallback that must become a 404
    // before a second parish exists (BACKLOG CAP-11).
    loader: async () => ({
        color: resolveLiturgicalColor(),
        parish: await resolveParish(),
    }),
    component: PublicLayout,
    errorComponent: PublicError,
    notFoundComponent: PublicNotFound,
})

function PublicLayout() {
    const { color } = Route.useLoaderData()
    const matches = useMatches()
    // The clerestory band fades to 35% as the seal lands. The page visibly
    // settles; the effect is legible as *done*.
    const settled = matches.some((m) => m.fullPath.endsWith("/thank-you"))

    return (
        <Narthex accentColor={color} settled={settled}>
            <Outlet />
        </Narthex>
    )
}

/**
 * The app has no error boundaries anywhere, so a render-time throw white-screens
 * it. On the one page a stranger reaches, a white screen is the parish looking
 * shut. Both branches below hand the reader a person instead.
 */
function PublicError() {
    return (
        <NarthexColumn>
            <main className="py-[var(--space-section)]">
                <ErrorState
                    title="Something went wrong at our end"
                    description="Not something you did. The form isn't loading just now, and a phone call works exactly as well."
                    onRetry={() => window.location.reload()}
                    retryLabel="Try again"
                    contact={
                        <>
                            Or call{" "}
                            <a href={PARISH.phoneHref}>{PARISH.phoneDisplay}</a>{" "}
                            ({PARISH.officeHoursShort}) — or email{" "}
                            <a href={`mailto:${PARISH.email}`}>
                                {PARISH.email}
                            </a>
                            .
                        </>
                    }
                />
            </main>
        </NarthexColumn>
    )
}

function PublicNotFound() {
    return (
        <NarthexColumn>
            <main className="py-[var(--space-section)]">
                <ErrorState
                    title="That page isn't here"
                    description="The link may have changed. If you were looking for how to get in touch about becoming Catholic, that's below."
                    contact={
                        <>
                            <a href="/becoming-catholic">Becoming Catholic</a> —
                            or call{" "}
                            <a href={PARISH.phoneHref}>{PARISH.phoneDisplay}</a>
                            .
                        </>
                    }
                />
            </main>
        </NarthexColumn>
    )
}
