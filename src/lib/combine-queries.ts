import type { QueryLike } from "@/components/ui/query-state"

/**
 * One `QueryLike` over several query results, so a surface stitched from more
 * than one query can still be handed to a single `QueryState`.
 *
 * The ladder is deliberately pessimistic: pending while ANY is pending, errored
 * if ANY errored. A dashboard timeline merged from five queries cannot honestly
 * render "everything recent" from four of them — a partial list presented as a
 * complete one is the same misleading half-truth as an empty state standing in
 * for a failure (BACKLOG UX-1).
 *
 * Scope it to the queries ONE surface reads. Passing every query on a page here
 * turns a single failed widget into a whole-page error, which is worse than the
 * bug this exists to fix.
 *
 * `data` is `true` rather than a tuple of results: callers already hold each
 * query's own `data`, so reading it from the closure leaves their existing
 * shapes — and their `?? []` guards — untouched.
 */
export function combineQueries(queries: QueryLike<unknown>[]): QueryLike<true> {
    const failed = queries.find((q) => q.isError)
    const isPending = queries.some((q) => q.isPending)

    return {
        isPending,
        isError: Boolean(failed),
        error: failed?.error ?? null,
        data: isPending || failed ? undefined : true,
        isFetching: queries.some((q) => q.isFetching),
        refetch: () => {
            for (const q of queries) q.refetch?.()
        },
    }
}
