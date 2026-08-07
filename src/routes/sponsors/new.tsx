import { useForm } from "@tanstack/react-form"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { Heart, Loader2, User, UserPlus } from "lucide-react"
import { useId } from "react"
import { Switch } from "@/components/ui/switch"
import { useCohorts } from "@/hooks/use-cohorts"
import { useCreateSponsor } from "@/hooks/use-sponsors"
import { useAuth } from "@/lib/auth"

export const Route = createFileRoute("/sponsors/new")({
    component: NewSponsor,
})

const inputClass =
    "w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm"

function NewSponsor() {
    const navigate = useNavigate()
    const createSponsor = useCreateSponsor()
    const { user } = useAuth()

    // Label association ids (BACKLOG A11Y-2)
    const fid = useId()

    const { data: cohorts } = useCohorts()
    const activeCohort = cohorts?.find((c) => c.isActive)

    const form = useForm({
        defaultValues: {
            firstName: "",
            lastName: "",
            email: "",
            phone: "",
            isParishMember: true,
            notes: "",
        },
        onSubmit: async ({ value }) => {
            await createSponsor.mutateAsync({
                firstName: value.firstName,
                lastName: value.lastName,
                email: value.email || null,
                phone: value.phone || null,
                isParishMember: value.isParishMember,
                parishId: user!.parishId,
                cohortId: activeCohort?.id ?? null,
                notes: value.notes || null,
                createdBy: user!.id,
            })
            navigate({ to: "/sponsors" })
        },
    })

    return (
        <form
            onSubmit={(e) => {
                e.preventDefault()
                e.stopPropagation()
                form.handleSubmit()
            }}
        >
            {/* Header */}
            <div className="animate-fade-up mb-5 flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold leading-tight tracking-tight">
                        Add Sponsor
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        Add a new sponsor to the parish
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Link
                        to="/sponsors"
                        className="rounded-lg border border-input bg-background px-4 py-2 text-sm font-medium hover:bg-accent transition-colors"
                    >
                        Cancel
                    </Link>
                    <form.Subscribe selector={(s) => s.isSubmitting}>
                        {(isSubmitting) => (
                            <button
                                type="submit"
                                disabled={isSubmitting}
                                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                            >
                                {isSubmitting ? (
                                    <Loader2
                                        size={14}
                                        className="animate-spin"
                                    />
                                ) : (
                                    <UserPlus size={14} />
                                )}
                                Add Sponsor
                            </button>
                        )}
                    </form.Subscribe>
                </div>
            </div>

            {/* Stacked card layout */}
            <div className="animate-fade-up stagger-1 grid gap-5">
                {/* ── Contact Information ── */}
                <div className="card-elevated p-5">
                    <h3 className="mb-3 flex items-center gap-2 text-base font-semibold leading-snug">
                        <User size={16} className="text-muted-foreground" />
                        Contact Information
                    </h3>
                    <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                            <form.Field
                                name="firstName"
                                validators={{
                                    onSubmit: ({ value }) =>
                                        !value
                                            ? "First name is required"
                                            : undefined,
                                }}
                            >
                                {(field) => (
                                    <div>
                                        <label
                                            htmlFor={`${fid}-firstName`}
                                            className="mb-1 block text-xs font-medium text-muted-foreground"
                                        >
                                            First Name *
                                        </label>
                                        <input
                                            id={`${fid}-firstName`}
                                            type="text"
                                            value={field.state.value}
                                            onChange={(e) =>
                                                field.handleChange(
                                                    e.target.value,
                                                )
                                            }
                                            onBlur={field.handleBlur}
                                            className={inputClass}
                                        />
                                        {field.state.meta.errors.length > 0 && (
                                            <p className="mt-0.5 text-xs text-destructive">
                                                {field.state.meta.errors[0]}
                                            </p>
                                        )}
                                    </div>
                                )}
                            </form.Field>
                            <form.Field
                                name="lastName"
                                validators={{
                                    onSubmit: ({ value }) =>
                                        !value
                                            ? "Last name is required"
                                            : undefined,
                                }}
                            >
                                {(field) => (
                                    <div>
                                        <label
                                            htmlFor={`${fid}-lastName`}
                                            className="mb-1 block text-xs font-medium text-muted-foreground"
                                        >
                                            Last Name *
                                        </label>
                                        <input
                                            id={`${fid}-lastName`}
                                            type="text"
                                            value={field.state.value}
                                            onChange={(e) =>
                                                field.handleChange(
                                                    e.target.value,
                                                )
                                            }
                                            onBlur={field.handleBlur}
                                            className={inputClass}
                                        />
                                        {field.state.meta.errors.length > 0 && (
                                            <p className="mt-0.5 text-xs text-destructive">
                                                {field.state.meta.errors[0]}
                                            </p>
                                        )}
                                    </div>
                                )}
                            </form.Field>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <form.Field name="email">
                                {(field) => (
                                    <div>
                                        <label
                                            htmlFor={`${fid}-email`}
                                            className="mb-1 block text-xs font-medium text-muted-foreground"
                                        >
                                            Email
                                        </label>
                                        <input
                                            id={`${fid}-email`}
                                            type="email"
                                            value={field.state.value}
                                            onChange={(e) =>
                                                field.handleChange(
                                                    e.target.value,
                                                )
                                            }
                                            className={inputClass}
                                        />
                                    </div>
                                )}
                            </form.Field>
                            <form.Field name="phone">
                                {(field) => (
                                    <div>
                                        <label
                                            htmlFor={`${fid}-phone`}
                                            className="mb-1 block text-xs font-medium text-muted-foreground"
                                        >
                                            Phone
                                        </label>
                                        <input
                                            id={`${fid}-phone`}
                                            type="tel"
                                            value={field.state.value}
                                            onChange={(e) =>
                                                field.handleChange(
                                                    e.target.value,
                                                )
                                            }
                                            className={inputClass}
                                        />
                                    </div>
                                )}
                            </form.Field>
                        </div>
                    </div>
                </div>

                {/* ── Notes & Details ── */}
                <div className="card-elevated p-5">
                    <h3 className="mb-3 flex items-center gap-2 text-base font-semibold leading-snug">
                        <Heart size={16} className="text-muted-foreground" />
                        Notes & Details
                    </h3>
                    <div className="space-y-3">
                        <div className="flex items-center justify-between rounded-lg border border-border/60 bg-muted/30 p-3">
                            <div className="text-sm">Parish Member</div>
                            <form.Field name="isParishMember">
                                {(field) => (
                                    <Switch
                                        checked={field.state.value}
                                        onCheckedChange={field.handleChange}
                                    />
                                )}
                            </form.Field>
                        </div>

                        <form.Field name="notes">
                            {(field) => (
                                <div>
                                    <label
                                        htmlFor={`${fid}-notes`}
                                        className="mb-1 block text-xs font-medium text-muted-foreground"
                                    >
                                        Notes
                                    </label>
                                    <textarea
                                        id={`${fid}-notes`}
                                        rows={2}
                                        placeholder="Background, availability, special skills..."
                                        value={field.state.value}
                                        onChange={(e) =>
                                            field.handleChange(e.target.value)
                                        }
                                        className={`${inputClass} resize-none`}
                                    />
                                </div>
                            )}
                        </form.Field>
                    </div>
                </div>
            </div>
        </form>
    )
}
