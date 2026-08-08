import { Link, useMatches } from "@tanstack/react-router"
import {
    CalendarDays,
    ChevronsLeft,
    ChevronsRight,
    FileBarChart,
    Heart,
    Home,
    Inbox,
    LogOut,
    Maximize,
    Minimize,
    Monitor,
    Moon,
    Settings,
    Sun,
    Users,
} from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useCohorts } from "@/hooks/use-cohorts"
import { usePendingCount } from "@/hooks/use-walk-in"
import { useAuth } from "@/lib/auth"
import { useSidebar } from "@/lib/sidebar"
import { useTheme } from "@/lib/theme"

const navItems = [
    { to: "/", label: "Home", icon: Home },
    { to: "/inquiries", label: "Inquiries", icon: Inbox },
    { to: "/participants", label: "Participants", icon: Users },
    { to: "/sponsors", label: "Sponsors", icon: Heart },
    { to: "/sessions", label: "Sessions", icon: CalendarDays },
    { to: "/reports", label: "Reports", icon: FileBarChart },
    { to: "/settings", label: "Settings", icon: Settings },
] as const

function NavTooltip({ label }: { label: string }) {
    return (
        <span className="animate-tooltip pointer-events-none absolute left-full top-1/2 ml-3 -translate-y-1/2 whitespace-nowrap rounded-lg bg-foreground px-2.5 py-1 text-xs font-medium text-background shadow-lg">
            {label}
        </span>
    )
}

export default function Header() {
    const matches = useMatches()
    const { user, logout } = useAuth()
    const { theme, setTheme } = useTheme()
    const { collapsed, toggle } = useSidebar()
    const { data: cohorts } = useCohorts()
    const activeCohort = cohorts?.find((c) => c.isActive)
    const { data: pendingCount } = usePendingCount(activeCohort?.name)
    const isKiosk = matches.some((m) => m.routeId.startsWith("/kiosk"))
    const [hoveredNav, setHoveredNav] = useState<string | null>(null)
    const [isFullscreen, setIsFullscreen] = useState(false)

    useEffect(() => {
        const onChange = () => setIsFullscreen(!!document.fullscreenElement)
        document.addEventListener("fullscreenchange", onChange)
        return () => document.removeEventListener("fullscreenchange", onChange)
    }, [])

    const toggleFullscreen = useCallback(() => {
        if (document.fullscreenElement) {
            document.exitFullscreen()
        } else {
            document.documentElement.requestFullscreen()
        }
    }, [])

    const cycleTheme = () => {
        const next =
            theme === "light" ? "dark" : theme === "dark" ? "system" : "light"
        setTheme(next)
    }

    const ThemeIcon =
        theme === "light" ? Sun : theme === "dark" ? Moon : Monitor

    if (isKiosk || !user) return null

    const currentPath = matches[matches.length - 1]?.fullPath ?? "/"

    const isActive = (to: string) =>
        to === "/" ? currentPath === "/" : currentPath.startsWith(to)

    const initials = user.fullName
        .split(" ")
        .map((n) => n[0])
        .join("")

    return (
        <>
            {/* ─── Desktop: Collapsible sidebar ─── */}
            <nav
                className="fixed inset-y-0 left-0 z-50 hidden flex-col py-4 transition-[width] duration-300 ease-out lg:flex"
                style={{ width: collapsed ? 60 : 200 }}
            >
                {/* User avatar / dropdown — top */}
                <div
                    className={`mb-3 pb-3 border-b border-border/30 ${collapsed ? "flex justify-center" : "px-2.5"}`}
                >
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            {collapsed ? (
                                <button
                                    className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-bold transition-transform hover:scale-105"
                                    style={{
                                        fontFamily: "var(--font-heading)",
                                    }}
                                >
                                    {initials}
                                </button>
                            ) : (
                                <button className="flex h-10 w-full items-center gap-3 rounded-xl px-3 text-left transition-colors hover:bg-accent/60">
                                    <span
                                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground text-[10px] font-bold"
                                        style={{
                                            fontFamily: "var(--font-heading)",
                                        }}
                                    >
                                        {initials}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-medium text-foreground">
                                            {user.fullName}
                                        </span>
                                    </span>
                                </button>
                            )}
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                            side="right"
                            align="start"
                            className="ml-2 w-56"
                        >
                            <DropdownMenuLabel className="font-normal">
                                <p
                                    className="text-sm font-semibold"
                                    style={{
                                        fontFamily: "var(--font-heading)",
                                    }}
                                >
                                    {user.fullName}
                                </p>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                    {user.email}
                                </p>
                                <p className="mt-0.5 text-[10px] font-medium uppercase tracking-widest text-muted-foreground/60">
                                    {user.role}
                                </p>
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                                onClick={logout}
                                className="gap-2 text-destructive focus:text-destructive"
                            >
                                <LogOut size={14} />
                                Sign Out
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>

                {/* Nav items */}
                <div
                    className={`flex flex-1 flex-col gap-1 ${collapsed ? "items-center" : "px-2.5"}`}
                >
                    {navItems.map((item) => {
                        const active = isActive(item.to)
                        const showBadge =
                            item.to === "/participants" &&
                            (pendingCount ?? 0) > 0
                        return (
                            <div
                                key={item.to}
                                className="relative"
                                onMouseEnter={() => setHoveredNav(item.to)}
                                onMouseLeave={() => setHoveredNav(null)}
                            >
                                <Link
                                    to={item.to}
                                    className={`flex items-center rounded-xl transition-all duration-200 ${
                                        collapsed
                                            ? "h-10 w-10 justify-center"
                                            : "h-10 gap-3 px-3"
                                    } ${
                                        active
                                            ? "bg-accent text-foreground shadow-sm"
                                            : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                                    }`}
                                    activeOptions={{ exact: item.to === "/" }}
                                >
                                    <span className="relative shrink-0">
                                        <item.icon size={20} />
                                        {showBadge && (
                                            <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-warning px-0.5 text-[9px] font-bold leading-none text-white">
                                                {pendingCount}
                                            </span>
                                        )}
                                    </span>
                                    {!collapsed && (
                                        <span className="truncate text-sm font-medium">
                                            {item.label}
                                        </span>
                                    )}
                                </Link>
                                {collapsed && hoveredNav === item.to && (
                                    <NavTooltip label={item.label} />
                                )}
                            </div>
                        )
                    })}
                </div>

                {/* Bottom: theme + collapse toggle */}
                <div
                    className={`flex flex-col gap-2 pt-2 ${collapsed ? "items-center" : "px-2.5"}`}
                >
                    {/* Theme toggle */}
                    <div
                        className="relative"
                        onMouseEnter={() => setHoveredNav("__theme")}
                        onMouseLeave={() => setHoveredNav(null)}
                    >
                        <button
                            onClick={cycleTheme}
                            className={`flex items-center rounded-xl text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground ${
                                collapsed
                                    ? "h-10 w-10 justify-center"
                                    : "h-10 w-full gap-3 px-3"
                            }`}
                        >
                            <ThemeIcon size={18} className="shrink-0" />
                            {!collapsed && (
                                <span className="truncate text-sm font-medium">
                                    {theme.charAt(0).toUpperCase() +
                                        theme.slice(1)}
                                </span>
                            )}
                        </button>
                        {collapsed && hoveredNav === "__theme" && (
                            <NavTooltip
                                label={`Theme: ${theme.charAt(0).toUpperCase() + theme.slice(1)}`}
                            />
                        )}
                    </div>

                    {/* Fullscreen toggle */}
                    <div
                        className="relative"
                        onMouseEnter={() => setHoveredNav("__fullscreen")}
                        onMouseLeave={() => setHoveredNav(null)}
                    >
                        <button
                            onClick={toggleFullscreen}
                            className={`flex items-center rounded-xl text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground ${
                                collapsed
                                    ? "h-10 w-10 justify-center"
                                    : "h-10 w-full gap-3 px-3"
                            }`}
                        >
                            {isFullscreen ? (
                                <Minimize size={18} className="shrink-0" />
                            ) : (
                                <Maximize size={18} className="shrink-0" />
                            )}
                            {!collapsed && (
                                <span className="truncate text-sm font-medium">
                                    {isFullscreen
                                        ? "Exit Fullscreen"
                                        : "Fullscreen"}
                                </span>
                            )}
                        </button>
                        {collapsed && hoveredNav === "__fullscreen" && (
                            <NavTooltip
                                label={
                                    isFullscreen
                                        ? "Exit Fullscreen"
                                        : "Fullscreen"
                                }
                            />
                        )}
                    </div>

                    {/* Collapse/Expand toggle */}
                    <div
                        className="relative"
                        onMouseEnter={() => setHoveredNav("__toggle")}
                        onMouseLeave={() => setHoveredNav(null)}
                    >
                        <button
                            onClick={toggle}
                            className={`flex items-center rounded-xl text-muted-foreground/50 transition-colors hover:bg-accent/60 hover:text-foreground ${
                                collapsed
                                    ? "h-10 w-10 justify-center"
                                    : "h-10 w-full gap-3 px-3"
                            }`}
                        >
                            {collapsed ? (
                                <ChevronsRight size={18} className="shrink-0" />
                            ) : (
                                <>
                                    <ChevronsLeft
                                        size={18}
                                        className="shrink-0"
                                    />
                                    <span className="truncate text-sm font-medium">
                                        Collapse
                                    </span>
                                </>
                            )}
                        </button>
                        {collapsed && hoveredNav === "__toggle" && (
                            <NavTooltip label="Expand sidebar" />
                        )}
                    </div>
                </div>
            </nav>

            {/* ─── Mobile: Floating pill tab bar ─── */}
            <nav className="animate-float-up fixed bottom-[14px] left-[14px] right-[14px] z-50 flex items-center justify-around rounded-full bg-surface-1/90 px-2 py-2 shadow-[var(--shadow-float)] backdrop-blur-xl lg:hidden">
                {navItems.map((item) => {
                    const active = isActive(item.to)
                    const showBadge =
                        item.to === "/participants" && (pendingCount ?? 0) > 0
                    return (
                        <Link
                            key={item.to}
                            to={item.to}
                            className={`flex flex-col items-center gap-0.5 rounded-full px-3 py-1.5 transition-all duration-200 ${
                                active
                                    ? "bg-accent text-foreground"
                                    : "text-muted-foreground"
                            }`}
                            activeOptions={{ exact: item.to === "/" }}
                        >
                            <span className="relative">
                                <item.icon size={20} />
                                {showBadge && (
                                    <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-warning px-0.5 text-[9px] font-bold leading-none text-white">
                                        {pendingCount}
                                    </span>
                                )}
                            </span>
                            <span className="text-[10px] font-medium leading-tight">
                                {item.label}
                            </span>
                        </Link>
                    )
                })}
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <button
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground text-[10px] font-bold"
                            style={{ fontFamily: "var(--font-heading)" }}
                        >
                            {initials}
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        side="top"
                        align="end"
                        className="mb-2 w-56"
                    >
                        <DropdownMenuLabel className="font-normal">
                            <p
                                className="text-sm font-semibold"
                                style={{ fontFamily: "var(--font-heading)" }}
                            >
                                {user.fullName}
                            </p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                                {user.email}
                            </p>
                            <p className="mt-0.5 text-[10px] font-medium uppercase tracking-widest text-muted-foreground/60">
                                {user.role}
                            </p>
                        </DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                            onClick={cycleTheme}
                            className="gap-2"
                        >
                            <ThemeIcon size={14} />
                            Theme:{" "}
                            {theme.charAt(0).toUpperCase() + theme.slice(1)}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                            onClick={toggleFullscreen}
                            className="gap-2"
                        >
                            {isFullscreen ? (
                                <Minimize size={14} />
                            ) : (
                                <Maximize size={14} />
                            )}
                            {isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                            onClick={logout}
                            className="gap-2 text-destructive focus:text-destructive"
                        >
                            <LogOut size={14} />
                            Sign Out
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </nav>
        </>
    )
}
