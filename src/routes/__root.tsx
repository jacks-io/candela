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
    shellComponent: RootDocument,
})

function RootComponent() {
    const matches = useMatches()
    const currentPath = matches[matches.length - 1]?.fullPath ?? "/"
    const isKiosk = currentPath.startsWith("/kiosk")
    const isFullscreen = currentPath.startsWith("/login") || currentPath.startsWith("/auth")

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
            <div className="content-panel bg-textured">
                {children}
            </div>
        </div>
    )
}

// Public routes that don't require auth
const PUBLIC_ROUTES = ["/login", "/kiosk", "/auth"]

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
