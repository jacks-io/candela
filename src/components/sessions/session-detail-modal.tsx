import { VisuallyHidden } from "radix-ui"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { SessionDetailContent } from "./session-detail-content"

export function SessionDetailModal({
    sessionId,
    open,
    onOpenChange,
}: {
    sessionId: string | null
    open: boolean
    onOpenChange: (open: boolean) => void
}) {
    if (!sessionId) return null

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className="sm:max-w-3xl max-h-[85vh] flex flex-col overflow-hidden p-0 transition-all duration-300 ease-in-out"
                showCloseButton={false}
            >
                <VisuallyHidden.Root>
                    <DialogTitle>Session Details</DialogTitle>
                </VisuallyHidden.Root>
                <SessionDetailContent
                    sessionId={sessionId}
                    onClose={() => onOpenChange(false)}
                />
            </DialogContent>
        </Dialog>
    )
}
