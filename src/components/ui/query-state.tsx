import { Loader2 } from "lucide-react"
import type * as React from "react"
import { useEffect } from "react"
import { ErrorState } from "#/components/ui/error-state"
import { cn } from "#/lib/utils"

/**
 * The subset of a TanStack Query result this component reads.
 *
 * Structural rather than `UseQueryResult` so it also accepts a `useQueries`
 * element, a hand-rolled result, or a test double — without any of them having
 * to satisfy the full discriminated union.
 */
export type QueryLike<TData, TError = Error> = {
    isPending: boolean
    isError: boolean
    error: TError | null
    data: TData | undefined
    isFetching?: boolean
    refetch?: () => unknown
}

export type QueryErrorContext<TError = Error> = {
    error: TError
    /** Re-runs the query. No-op if the result has no `refetch`. */
    retry: () => void
    /** True while a retry triggered from this branch is in flight. */
    isRetrying: boolean
}

type QueryStateProps<TData, TError = Error> = {
    query: QueryLike<TData, TError>

    /**
     * REQUIRED, and there is no overload that omits it.
     *
     * Either a noun phrase naming what failed to load — "the participant
     * roster", "this session" — which the default `ErrorState` card renders,
     * or a render function for full control.
     *
     * This prop is required rather than defaulted because the defect it exists
     * to prevent is *omission*: BACKLOG UX-1 records zero `isError` reads
     * app-wide, so today every list renders its empty state on failure. Making
     * the branch impossible to leave out turns that from a silent, misleading
     * runtime state into a compile error.
     */
    error: string | ((ctx: QueryErrorContext<TError>) => React.ReactNode)

    /**
     * Rendered when the query resolves with no rows. Omit for queries that
     * cannot meaningfully be empty (a single record, a count) — the empty
     * branch is then skipped entirely.
     */
    empty?: React.ReactNode

    /** Rendered while pending. Defaults to a centred spinner. */
    pending?: React.ReactNode

    /**
     * Decides whether resolved data counts as empty.
     * Defaults to "an array with no items". Anything else is never empty.
     */
    isEmpty?: (data: TData) => boolean

    /** Passed to the default `ErrorState` as its human off-ramp. */
    contact?: React.ReactNode

    /** Merged onto the default pending spinner's wrapper. */
    pendingClassName?: string

    children: (data: TData) => React.ReactNode
}

function defaultIsEmpty(data: unknown): boolean {
    return Array.isArray(data) && data.length === 0
}

function DefaultPending({ className }: { className?: string }) {
    return (
        // <output> carries an implicit role="status", so the spinner announces
        // itself without a redundant ARIA attribute.
        <output
            data-slot="query-state-pending"
            className={cn("flex items-center justify-center py-12", className)}
        >
            <Loader2
                aria-hidden="true"
                className="size-5 animate-spin text-muted-foreground"
            />
            <span className="sr-only">Loading…</span>
        </output>
    )
}

/**
 * The State Ladder. Renders, strictly in this order:
 *
 *     error → pending → empty → data
 *
 * **Error is checked before empty, and that inversion is the entire point.**
 * BACKLOG UX-1: with zero `isError` reads in the codebase, a failed query today
 * falls through to the empty state, so the parish director sees "No
 * participants yet — get started by adding your first participant" when in fact
 * the network is down. That is actively misleading, and it invites re-entry of
 * data that already exists.
 *
 *     <QueryState
 *         query={participants}
 *         error="the participant roster"
 *         empty={<p>No participants yet</p>}
 *     >
 *         {(data) => <ParticipantList items={data} />}
 *     </QueryState>
 *
 * Note the shape it replaces: `data && data.length > 0 ? … : <Empty/>` fails
 * open — on error both branches evaluate against `undefined` and the user gets
 * a blank region under a header reading "0 sponsors" (BACKLOG UX-2). Ban it in
 * review; this component is the replacement.
 */
export function QueryState<TData, TError = Error>({
    query,
    error,
    empty,
    pending,
    isEmpty,
    contact,
    pendingClassName,
    children,
}: QueryStateProps<TData, TError>) {
    const queryError = query.isError ? query.error : null

    // The error object never reaches the UI — ErrorState takes copy, not an
    // Error — so log it here or lose it entirely when debugging.
    useEffect(() => {
        if (queryError && import.meta.env.DEV) {
            console.error("[QueryState]", queryError)
        }
    }, [queryError])

    // 1. Error — but ONLY when there is nothing good to show.
    //
    // TanStack Query keeps the last successful `data` populated while a
    // background refetch runs, and sets `isError` if that refetch fails. Testing
    // `isError` first would therefore throw away a perfectly good cached roster
    // the moment a refresh blipped — replacing a working screen with an error
    // card, which is a worse outcome than the stale list and exactly the kind of
    // regression this component exists to prevent.
    //
    // So: a failed refetch over existing data falls through to the data branch.
    // Only a query that has never succeeded renders the error.
    const hasData = query.data !== undefined

    if (query.isError && !hasData) {
        const ctx: QueryErrorContext<TError> = {
            error: query.error as TError,
            retry: () => void query.refetch?.(),
            isRetrying: Boolean(query.isFetching),
        }

        if (typeof error === "function") return <>{error(ctx)}</>

        return (
            <ErrorState
                what={error}
                onRetry={query.refetch ? ctx.retry : undefined}
                isRetrying={ctx.isRetrying}
                contact={contact}
            />
        )
    }

    // 2. Pending.
    if (query.isPending) {
        return <>{pending ?? <DefaultPending className={pendingClassName} />}</>
    }

    // Either settled successfully, or a refetch failed over data we already
    // have. Both mean `data` is present; TanStack Query does not express that in
    // the type, hence the assertion.
    const data = query.data as TData

    // 3. Empty — only when the caller supplied a treatment for it.
    if (
        empty !== undefined &&
        (isEmpty ? isEmpty(data) : defaultIsEmpty(data))
    ) {
        return <>{empty}</>
    }

    // 4. Data.
    return <>{children(data)}</>
}

export type { QueryStateProps }
