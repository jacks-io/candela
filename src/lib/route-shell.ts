/**
 * Which chrome a route renders in — declared by the route itself, in its own
 * file, next to its component.
 *
 * The root today decides this by prefix-matching the current path against two
 * separate string literals (`isFullscreen` at `__root.tsx` and `PUBLIC_ROUTES`
 * below it). For a route that accepts PII from the public internet, "someone
 * remembered to edit an array in a different file" is not an acceptable safety
 * property — and the two arrays can drift, so a chrome-free route is not
 * necessarily an auth-exempt one.
 *
 * A route in the `"public"` shell renders OUTSIDE `AuthProvider`,
 * `SidebarProvider`, `AuthGuard` and `Header`. There is no `if (user)` branch
 * anywhere in that subtree that could mount app chrome, and no provider from
 * which an authenticated identity could be read.
 */
export type Shell = "app" | "fullscreen" | "kiosk" | "public"

declare module "@tanstack/react-router" {
    interface StaticDataRouteOption {
        shell?: Shell
    }
}

export const SHELL_DEFAULT: Shell = "app"
