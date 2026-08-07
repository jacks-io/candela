import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { CreateSessionForm } from "./create-session-form"

export function CreateSessionModal({
    open,
    onOpenChange,
    defaultDate,
}: {
    open: boolean
    onOpenChange: (open: boolean) => void
    defaultDate?: string
}) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Create Session</DialogTitle>
                    <DialogDescription>
                        Schedule a new OCIA session
                    </DialogDescription>
                </DialogHeader>
                <CreateSessionForm
                    defaultDate={defaultDate}
                    onSuccess={() => onOpenChange(false)}
                    onCancel={() => onOpenChange(false)}
                />
            </DialogContent>
        </Dialog>
    )
}
