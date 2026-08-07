import { Loader2, TriangleAlert } from "lucide-react"
import type * as React from "react"
import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "#/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "#/components/ui/dialog"
import { cn } from "#/lib/utils"

/**
 * Turns a rejection into a sentence. Never a stack — `.stack` is not read here
 * and must not be rendered anywhere in the UI.
 */
function defaultFormatError(error: unknown): React.ReactNode {
    if (error instanceof Error && error.message) return error.message
    if (typeof error === "string" && error) return error
    return "That didn't work. Nothing was changed — please try again."
}

type ConfirmDialogProps = {
    open: boolean
    onOpenChange: (open: boolean) => void

    title: React.ReactNode
    /**
     * The consequence, stated plainly. Say what will be destroyed and how much
     * of it: "All attendance records, stage transitions, and sacrament records
     * will also be deleted."
     */
    description?: React.ReactNode
    /** Extra body content between the description and the footer. */
    children?: React.ReactNode

    confirmLabel?: React.ReactNode
    cancelLabel?: React.ReactNode

    /** Red confirm button, warning icon, and focus parked on Cancel on open. */
    destructive?: boolean

    /**
     * External pending state — pass `mutation.isPending` when the caller owns
     * the mutation. Combined with the internal await state, so either is enough.
     */
    pending?: boolean

    /** Disables confirm for reasons of the caller's own (unmet preconditions). */
    confirmDisabled?: boolean

    /**
     * Runs on confirm. **Awaited.**
     *
     * - Resolves → the dialog closes.
     * - Rejects  → the dialog **stays open** and renders the reason.
     *
     * Do not close the dialog yourself inside this handler.
     */
    onConfirm: () => void | Promise<void>

    /** Called after a rejection, for logging or a toast. */
    onError?: (error: unknown) => void

    /** Maps a rejection to display copy. Defaults to `error.message`. */
    formatError?: (error: unknown) => React.ReactNode

    className?: string
}

/**
 * Confirmation built on the Radix `Dialog` in `ui/dialog.tsx`, so it inherits a
 * focus trap, Escape, scroll lock, `aria-modal`, and focus return for free.
 *
 * BACKLOG A11Y-5: nine hand-rolled `fixed inset-0` overlays exist with none of
 * that — two of them fight an open Radix `Sheet` for focus. New code uses this;
 * never hand-roll a modal.
 *
 * BACKLOG UX-9 is the second half of the job, and it is the part that is easy
 * to get wrong. Two existing dialogs close in a `finally` block and therefore
 * report success even when the delete failed:
 *
 *     try { await remove() } finally { setOpen(false) }   // ← the bug
 *
 * The user sees the dialog dismiss, believes the record is gone, and finds it
 * again on the next refetch. Here `onConfirm` is awaited and the dialog closes
 * **only on resolve** — a rejection keeps it open and surfaces the reason, so
 * the failure is never silent and the action stays retryable in place.
 */
function ConfirmDialog({
    open,
    onOpenChange,
    title,
    description,
    children,
    confirmLabel = "Confirm",
    cancelLabel = "Cancel",
    destructive = false,
    pending = false,
    confirmDisabled = false,
    onConfirm,
    onError,
    formatError = defaultFormatError,
    className,
}: ConfirmDialogProps) {
    const [running, setRunning] = useState(false)
    const [failure, setFailure] = useState<React.ReactNode>(null)
    const cancelRef = useRef<HTMLButtonElement>(null)
    const mounted = useRef(true)

    useEffect(() => {
        mounted.current = true
        return () => {
            mounted.current = false
        }
    }, [])

    // A reopened dialog must not show the previous attempt's failure.
    useEffect(() => {
        if (open) setFailure(null)
    }, [open])

    const busy = running || pending

    const handleConfirm = useCallback(async () => {
        if (busy) return
        setFailure(null)
        setRunning(true)
        try {
            await onConfirm()
            // Success — and only success — closes.
            if (mounted.current) onOpenChange(false)
        } catch (error) {
            // Deliberately NOT a finally block. See the doc comment above.
            if (mounted.current) setFailure(formatError(error))
            onError?.(error)
        } finally {
            if (mounted.current) setRunning(false)
        }
    }, [busy, onConfirm, onOpenChange, onError, formatError])

    // A dismissal mid-flight would leave the user unsure whether it ran.
    const handleOpenChange = useCallback(
        (next: boolean) => {
            if (busy && !next) return
            onOpenChange(next)
        },
        [busy, onOpenChange],
    )

    const blockWhileBusy = useCallback(
        (event: Event) => {
            if (busy) event.preventDefault()
        },
        [busy],
    )

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent
                data-slot="confirm-dialog"
                showCloseButton={!busy}
                className={cn("sm:max-w-md", className)}
                aria-describedby={description ? undefined : ""}
                onEscapeKeyDown={blockWhileBusy}
                onPointerDownOutside={blockWhileBusy}
                onInteractOutside={blockWhileBusy}
                onOpenAutoFocus={(event) => {
                    // Park focus on Cancel for a destructive action, so a stray
                    // Enter on open cannot destroy anything.
                    if (destructive && cancelRef.current) {
                        event.preventDefault()
                        cancelRef.current.focus()
                    }
                }}
            >
                <DialogHeader>
                    <DialogTitle
                        className={cn(destructive && "flex items-center gap-2")}
                    >
                        {destructive && (
                            <TriangleAlert
                                aria-hidden="true"
                                className="size-5 shrink-0 text-destructive"
                            />
                        )}
                        {title}
                    </DialogTitle>
                    {description && (
                        <DialogDescription>{description}</DialogDescription>
                    )}
                </DialogHeader>

                {children}

                {failure && (
                    <p
                        role="alert"
                        data-slot="confirm-dialog-error"
                        className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-destructive text-sm"
                    >
                        {failure}
                    </p>
                )}

                <DialogFooter>
                    <Button
                        ref={cancelRef}
                        type="button"
                        variant="outline"
                        size="touch"
                        disabled={busy}
                        onClick={() => onOpenChange(false)}
                    >
                        {cancelLabel}
                    </Button>
                    <Button
                        type="button"
                        variant={destructive ? "destructive" : "default"}
                        size="touch"
                        disabled={busy || confirmDisabled}
                        onClick={() => void handleConfirm()}
                    >
                        {busy && (
                            <Loader2
                                aria-hidden="true"
                                className="animate-spin"
                            />
                        )}
                        {confirmLabel}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

export { ConfirmDialog, defaultFormatError }
export type { ConfirmDialogProps }
