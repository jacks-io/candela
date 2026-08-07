import { RefreshCw, TriangleAlert } from "lucide-react"
import type * as React from "react"
import { Button } from "#/components/ui/button"
import { cn } from "#/lib/utils"

type ErrorStateProps = Omit<React.ComponentProps<"div">, "title"> & {
    /** Headline. Keep it plain and non-technical. */
    title?: React.ReactNode
    /**
     * What failed, in a noun phrase the reader recognises — "the participant
     * roster", "this session". Used to build the default description. Ignored
     * when `description` is supplied.
     */
    what?: string
    /** Overrides the description built from `what`. */
    description?: React.ReactNode
    /** Retry affordance. Omit only when there is genuinely nothing to retry. */
    onRetry?: () => void
    retryLabel?: string
    /** Disables the retry button and swaps in a spinner. */
    isRetrying?: boolean
    /**
     * The human off-ramp. A phone number, "call the parish office", a mailto —
     * whatever gets the reader to a person when the app cannot help them.
     *
     *     contact={<a href="tel:+15555550123">Call the parish office</a>}
     */
    contact?: React.ReactNode
    /** Extra actions rendered beside Try again. */
    action?: React.ReactNode
    /** "card" is the default surface. "inline" drops the border and padding. */
    variant?: "card" | "inline"
}

/**
 * The failure surface. Used by `QueryState` and standalone.
 *
 * BACKLOG UX-1: this codebase has zero `isError` reads, so a network failure
 * renders the *empty* state — "No participants yet" — which invites a director
 * to re-enter data that already exists. This component is the sibling every
 * empty state is missing.
 *
 * Two deliberate constraints:
 *
 * 1. **It cannot render a stack trace, because it never receives an error.**
 *    The props are copy, not an `Error`. There is no `error` prop to leak a
 *    Postgres message, a schema name, or a trace into the UI.
 * 2. **It carries a human off-ramp.** An error that only offers "Try again"
 *    strands a user whose network is genuinely down. `contact` is the way out
 *    of the application.
 */
function ErrorState({
    title = "Something went wrong",
    what,
    description,
    onRetry,
    retryLabel = "Try again",
    isRetrying = false,
    contact,
    action,
    variant = "card",
    className,
    ...props
}: ErrorStateProps) {
    const body =
        description ??
        (what
            ? `We couldn't load ${what}. This is usually a connection problem, not something you did.`
            : "We couldn't load this. This is usually a connection problem, not something you did.")

    return (
        <div
            data-slot="error-state"
            data-variant={variant}
            role="alert"
            className={cn(
                "flex flex-col items-center gap-3 text-center",
                variant === "card" &&
                    "rounded-lg border border-destructive/30 bg-destructive/5 p-6",
                className,
            )}
            {...props}
        >
            <TriangleAlert
                aria-hidden="true"
                className="size-6 shrink-0 text-destructive"
            />

            <div className="space-y-1">
                <p className="font-medium text-foreground text-sm">{title}</p>
                <p className="max-w-prose text-muted-foreground text-sm">
                    {body}
                </p>
            </div>

            {(onRetry || action) && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                    {onRetry && (
                        <Button
                            type="button"
                            variant="outline"
                            size="touch"
                            onClick={onRetry}
                            disabled={isRetrying}
                        >
                            <RefreshCw
                                aria-hidden="true"
                                className={cn(isRetrying && "animate-spin")}
                            />
                            {isRetrying ? "Retrying…" : retryLabel}
                        </Button>
                    )}
                    {action}
                </div>
            )}

            {contact && (
                <div
                    data-slot="error-state-contact"
                    className="text-muted-foreground text-sm [&_a]:font-medium [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-4"
                >
                    {contact}
                </div>
            )}
        </div>
    )
}

export { ErrorState }
export type { ErrorStateProps }
