import { useForm } from "@tanstack/react-form"
import { Loader2 } from "lucide-react"
import { useId } from "react"
import { DatePicker } from "@/components/ui/date-picker"
import { useCohorts } from "@/hooks/use-cohorts"
import { useCreateSession } from "@/hooks/use-sessions"
import { useAuth } from "@/lib/auth"
import { todayDateString } from "@/lib/utils"

export function CreateSessionForm({
    defaultDate,
    onSuccess,
    onCancel,
}: {
    defaultDate?: string
    onSuccess?: () => void
    onCancel?: () => void
}) {
    const createSession = useCreateSession()
    const { user } = useAuth()

    // Label association ids (BACKLOG A11Y-2)
    const fid = useId()

    const { data: cohorts } = useCohorts()
    const activeCohort = cohorts?.find((c) => c.isActive)

    const form = useForm({
        defaultValues: {
            date: defaultDate ?? todayDateString(),
            topic: "",
            notes: "",
        },
        onSubmit: async ({ value }) => {
            await createSession.mutateAsync({
                date: value.date,
                topic: value.topic,
                catechistId: null,
                parishId: user!.parishId,
                cohortId: activeCohort?.id ?? null,
                notes: value.notes || null,
                createdBy: user?.id ?? null,
            })
            onSuccess?.()
        },
    })

    return (
        <form
            onSubmit={(e) => {
                e.preventDefault()
                e.stopPropagation()
                form.handleSubmit()
            }}
            className="space-y-5"
        >
            <form.Field
                name="date"
                validators={{
                    onSubmit: ({ value }) =>
                        !value ? "Date is required" : undefined,
                }}
            >
                {(field) => (
                    <div>
                        <label
                            htmlFor={`${fid}-date`}
                            className="mb-1 block text-sm font-medium"
                        >
                            Date *
                        </label>
                        <DatePicker
                            id={`${fid}-date`}
                            value={field.state.value}
                            onChange={(v) => field.handleChange(v)}
                        />
                        {field.state.meta.errors.length > 0 && (
                            <p className="mt-1 text-xs text-destructive">
                                {field.state.meta.errors[0]}
                            </p>
                        )}
                    </div>
                )}
            </form.Field>

            <form.Field
                name="topic"
                validators={{
                    onSubmit: ({ value }) =>
                        !value ? "Topic is required" : undefined,
                }}
            >
                {(field) => (
                    <div>
                        <label
                            htmlFor={`${fid}-topic`}
                            className="mb-1 block text-sm font-medium"
                        >
                            Topic *
                        </label>
                        <input
                            id={`${fid}-topic`}
                            type="text"
                            placeholder="e.g., Introduction to the Creed"
                            value={field.state.value}
                            onChange={(e) => field.handleChange(e.target.value)}
                            onBlur={field.handleBlur}
                            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                        />
                        {field.state.meta.errors.length > 0 && (
                            <p className="mt-1 text-xs text-destructive">
                                {field.state.meta.errors[0]}
                            </p>
                        )}
                    </div>
                )}
            </form.Field>

            <form.Field name="notes">
                {(field) => (
                    <div>
                        <label
                            htmlFor={`${fid}-notes`}
                            className="mb-1 block text-sm font-medium"
                        >
                            Notes
                        </label>
                        <textarea
                            id={`${fid}-notes`}
                            rows={3}
                            value={field.state.value}
                            onChange={(e) => field.handleChange(e.target.value)}
                            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                        />
                    </div>
                )}
            </form.Field>

            <div className="flex justify-end gap-3">
                {onCancel && (
                    <button
                        type="button"
                        onClick={onCancel}
                        className="rounded-lg border border-input bg-background px-4 py-2 text-sm font-medium hover:bg-accent transition-colors"
                    >
                        Cancel
                    </button>
                )}
                <form.Subscribe selector={(s) => s.isSubmitting}>
                    {(isSubmitting) => (
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                        >
                            {isSubmitting && (
                                <Loader2 size={14} className="animate-spin" />
                            )}
                            Create Session
                        </button>
                    )}
                </form.Subscribe>
            </div>
        </form>
    )
}
