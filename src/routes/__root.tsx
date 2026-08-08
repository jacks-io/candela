import { TanStackDevtools } from "@tanstack/react-devtools"
import type { QueryClient } from "@tanstack/react-query"
import {
    createRootRouteWithContext,
    HeadContent,
    Outlet,
    Scripts,
    useMatches,
    useNavigate,
} from "@tanstack/react-router"
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools"
import { useEffect } from "react"
import Header from "../components/Header"
import { ErrorState } from "../components/ui/error-state"
import TanStackQueryDevtools from "../integrations/tanstack-query/devtools"
import TanStackQueryProvider from "../integrations/tanstack-query/root-provider"
import { AuthProvider, useAuth } from "../lib/auth"
import { resolveUnmarkedAttendance } from "../lib/resolve-attendance"
import { SidebarProvider, useSidebar } from "../lib/sidebar"
import { ThemeProvider } from "../lib/theme"
import appCss from "../styles.css?url"

interface MyRouterContext {
    queryClient: QueryClient
}

export const Route = createRootRouteWithContext<MyRouterContext>()({
    head: () => ({
        meta: [
            {
                charSet: "utf-8",
            },
            {
                name: "viewport",
                content: "width=device-width, initial-scale=1",
            },
            {
                title: "OCIA Manager — Saint Michael Parish",
            },
        ],
        links: [
            {
                rel: "stylesheet",
                href: appCss,
            },
        ],
    }),
    component: RootComponent,
    errorComponent: AppError,
    shellComponent: RootDocument,
})

/**
 * The authenticated app's error boundary — the one the staff shell never had.
 *
 * BACKLOG UX-1: there were zero `errorComponent`s and zero React error
 * boundaries in the app, so any render-time throw white-screened it. A blank
 * page tells a catechist nothing, least of all whether the attendance they just
 * took was saved.
 *
 * It hangs off the ROOT rather than a shared authenticated layout because there
 * is no such layout: `/`, `/participants`, `/sessions`, `/reports` and
 * `/settings` are all direct children of the root. Public pages never reach
 * this — `_public.tsx` declares its own `errorComponent`, and the nearest
 * boundary wins — so the copy below is written for staff, not for a stranger.
 *
 * Rendering here means the route's component tree (and with it the header and
 * sidebar) is gone, so the recovery has to be self-contained: reload, or a
 * plain anchor back to the dashboard. `<Link>` would need a live router match
 * that the throw took out.
 */
function AppError() {
    return (
        <main className="mx-auto max-w-2xl px-4 py-20 md:px-8">
            <ErrorState
                title="This screen stopped working"
                description="Something failed while drawing the page. Nothing you entered has been lost, and nothing was changed. Reloading usually clears it."
                onRetry={() => window.location.reload()}
                retryLabel="Reload the page"
                contact={
                    <>
                        Or go back to the <a href="/">dashboard</a>. If it keeps
                        happening, note what you were doing and tell your parish
                        administrator.
                    </>
                }
            />
        </main>
    )
}

function RootComponent() {
    const matches = useMatches()
    const currentPath = matches[matches.length - 1]?.fullPath ?? "/"
    const isKiosk = currentPath.startsWith("/kiosk")
    const isFullscreen =
        currentPath.startsWith("/login") || currentPath.startsWith("/auth")

    // A route in the "public" shell declares it in its own file via
    // `staticData`, rather than being listed in PUBLIC_ROUTES below. Returning
    // here — above AuthProvider, SidebarProvider, AuthGuard and Header — is
    // what makes the guarantee structural: the public subtree has no branch
    // that can mount app chrome, no provider holding an authenticated
    // identity, and nothing that fires a Supabase query. Contrast Header,
    // which mounts, subscribes to useAuth(), runs its pending-count query and
    // only THEN returns null.
    const declaredShell = [...matches]
        .reverse()
        .find((m) => m.staticData?.shell)?.staticData.shell

    if (declaredShell === "public") {
        return (
            <ThemeProvider>
                <Outlet />
            </ThemeProvider>
        )
    }

    return (
        <ThemeProvider>
            <AuthProvider>
                <SidebarProvider>
                    <AuthGuard>
                        {isFullscreen ? (
                            <Outlet />
                        ) : (
                            <>
                                <Header />
                                {isKiosk ? (
                                    <Outlet />
                                ) : (
                                    <ContentShell>
                                        <Outlet />
                                        <div className="h-20 lg:hidden" />
                                    </ContentShell>
                                )}
                            </>
                        )}
                    </AuthGuard>
                </SidebarProvider>
            </AuthProvider>
        </ThemeProvider>
    )
}

function ContentShell({ children }: { children: React.ReactNode }) {
    const { collapsed } = useSidebar()
    return (
        <div
            className="fixed inset-0 overflow-hidden transition-[padding-left] duration-300 ease-out"
            style={{ paddingLeft: `var(--sidebar-pl, 0px)` }}
        >
            <style>{`
                @media (min-width: 1024px) {
                    :root { --sidebar-pl: ${collapsed ? "60px" : "200px"}; }
                }
                @media (max-width: 1023px) {
                    :root { --sidebar-pl: 0px; }
                }
            `}</style>
            <div className="content-panel bg-textured">{children}</div>
        </div>
    )
}

// Public routes that don't require auth
// The kiosk is staff-initiated: a catechist signs in, opens it, then hands the
// tablet over. It is NOT an anonymous surface, so it is not exempt from the
// auth guard. Add "/kiosk" back here only if that changes.
const PUBLIC_ROUTES = ["/login", "/auth"]

function AuthGuard({ children }: { children: React.ReactNode }) {
    const { user, isLoading } = useAuth()
    const navigate = useNavigate()
    const matches = useMatches()
    const currentPath = matches[matches.length - 1]?.fullPath ?? "/"

    const isPublic = PUBLIC_ROUTES.some((r) => currentPath.startsWith(r))

    useEffect(() => {
        if (isLoading) return

        if (!user && !isPublic) {
            navigate({ to: "/login" })
        }

        if (user && currentPath.startsWith("/login")) {
            navigate({ to: "/" })
        }
    }, [user, isLoading, isPublic, navigate])

    // Resolve unmarked attendance for past sessions once on login
    useEffect(() => {
        if (user) {
            resolveUnmarkedAttendance()
        }
    }, [user])

    if (isLoading) {
        return (
            <div className="flex min-h-screen items-center justify-center">
                <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
            </div>
        )
    }

    if (!user && !isPublic) {
        return null
    }

    return <>{children}</>
}

function RootDocument({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en">
            <head>
                <HeadContent />
            </head>
            <body>
                <TanStackQueryProvider>
                    {children}
                    <TanStackDevtools
                        config={{
                            position: "bottom-right",
                        }}
                        plugins={[
                            {
                                name: "Tanstack Router",
                                render: <TanStackRouterDevtoolsPanel />,
                            },
                            TanStackQueryDevtools,
                        ]}
                    />
                </TanStackQueryProvider>
                <Scripts />
            </body>
        </html>
    )
}
