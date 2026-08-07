import { useForm } from "@tanstack/react-form"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { Church, Heart, Loader2, User, UserPlus } from "lucide-react"
import { useId } from "react"
import { AddressAutocomplete } from "@/components/address-autocomplete"
import { DatePicker } from "@/components/ui/date-picker"
import { Disclosure } from "@/components/ui/disclosure"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { useCohorts } from "@/hooks/use-cohorts"
import { useCreateParticipant } from "@/hooks/use-participants"
import { useSponsors } from "@/hooks/use-sponsors"
import { useStages } from "@/hooks/use-stages"
import { useAuth } from "@/lib/auth"
import {
    getTrackForType,
    MARRIAGE_STATUS_LABELS,
    MARRIAGE_STATUSES,
    PARTICIPANT_TYPE_LABELS,
    PARTICIPANT_TYPES,
    type Participant,
} from "@/lib/types"

export const Route = createFileRoute("/participants/new")({
    component: NewParticipant,
})

const inputClass =
    "w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm"

function NewParticipant() {
    const navigate = useNavigate()
    const createParticipant = useCreateParticipant()
    const { data: stages } = useStages()
    const { data: cohorts } = useCohorts()
    const { user } = useAuth()

    // Label association ids (BACKLOG A11Y-2)
    const fid = useId()

    const activeCohortObj = cohorts?.find((c) => c.isActive)
    const activeCohort = activeCohortObj?.name ?? ""
    const { data: sponsors } = useSponsors(activeCohortObj?.id)

    const form = useForm({
        defaultValues: {
            firstName: "",
            lastName: "",
            type: "catechumen" as Participant["type"],
            email: "",
            phone: "",
            address: "",
            city: "",
            state: "",
            zip: "",
            dateOfBirth: "",
            denominationOfOrigin: "",
            currentStageId: "",
            sponsorId: "",
            notes: "",
            marriageStatus: "",
            interviewCompleted: false,
            birthCertificateProvided: false,
        },
        onSubmit: async ({ value }) => {
            const track = getTrackForType(value.type)
            const trackStages = (stages ?? []).filter((s) => s.track === track)
            const stageId = value.currentStageId || (trackStages[0]?.id ?? "")
            await createParticipant.mutateAsync({
                firstName: value.firstName,
                lastName: value.lastName,
                type: value.type,
                email: value.email || null,
                phone: value.phone || null,
                address: value.address || null,
                city: value.city || null,
                state: value.state || null,
                zip: value.zip || null,
                dateOfBirth: value.dateOfBirth || null,
                denominationOfOrigin: value.denominationOfOrigin || null,
                cohortYear: activeCohort,
                currentStageId: stageId,
                sponsorId: value.sponsorId || null,
                status: "active",
                parishId: user!.parishId,
                notes: value.notes || null,
                marriageStatus:
                    (value.marriageStatus as (typeof MARRIAGE_STATUSES)[number]) ||
                    null,
                interviewCompleted: value.interviewCompleted,
                birthCertificateProvided: value.birthCertificateProvided,
                createdBy: user!.id,
            })
            navigate({ to: "/participants" })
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
                        Add Participant
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        Enroll a new participant in the OCIA program
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Link
                        to="/participants"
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
                                Add Participant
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

                        <form.Subscribe
                            selector={(s) => ({
                                address: s.values.address,
                                city: s.values.city,
                                state: s.values.state,
                                zip: s.values.zip,
                                dateOfBirth: s.values.dateOfBirth,
                            })}
                        >
                            {(vals) => (
                                <Disclosure
                                    label="Address & date of birth"
                                    filledCount={
                                        [
                                            vals.address,
                                            vals.city,
                                            vals.state,
                                            vals.zip,
                                            vals.dateOfBirth,
                                        ].filter(Boolean).length
                                    }
                                >
                                    <div className="space-y-3">
                                        <div>
                                            <label
                                                htmlFor={`${fid}-address`}
                                                className="mb-1 block text-xs font-medium text-muted-foreground"
                                            >
                                                Address
                                            </label>
                                            <form.Field name="address">
                                                {(field) => (
                                                    <AddressAutocomplete
                                                        id={`${fid}-address`}
                                                        value={
                                                            field.state.value
                                                        }
                                                        onChange={(v) =>
                                                            field.handleChange(
                                                                v,
                                                            )
                                                        }
                                                        onSelect={(parsed) => {
                                                            form.setFieldValue(
                                                                "city",
                                                                parsed.city,
                                                            )
                                                            form.setFieldValue(
                                                                "state",
                                                                parsed.state,
                                                            )
                                                            form.setFieldValue(
                                                                "zip",
                                                                parsed.zip,
                                                            )
                                                        }}
                                                        onBlur={
                                                            field.handleBlur
                                                        }
                                                        className={inputClass}
                                                    />
                                                )}
                                            </form.Field>
                                        </div>

                                        <div className="grid grid-cols-3 gap-3">
                                            <form.Field name="city">
                                                {(field) => (
                                                    <div>
                                                        <label
                                                            htmlFor={`${fid}-city`}
                                                            className="mb-1 block text-xs font-medium text-muted-foreground"
                                                        >
                                                            City
                                                        </label>
                                                        <input
                                                            id={`${fid}-city`}
                                                            type="text"
                                                            value={
                                                                field.state
                                                                    .value
                                                            }
                                                            onChange={(e) =>
                                                                field.handleChange(
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            className={
                                                                inputClass
                                                            }
                                                        />
                                                    </div>
                                                )}
                                            </form.Field>
                                            <form.Field name="state">
                                                {(field) => (
                                                    <div>
                                                        <label
                                                            htmlFor={`${fid}-state`}
                                                            className="mb-1 block text-xs font-medium text-muted-foreground"
                                                        >
                                                            State
                                                        </label>
                                                        <input
                                                            id={`${fid}-state`}
                                                            type="text"
                                                            value={
                                                                field.state
                                                                    .value
                                                            }
                                                            onChange={(e) =>
                                                                field.handleChange(
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            className={
                                                                inputClass
                                                            }
                                                        />
                                                    </div>
                                                )}
                                            </form.Field>
                                            <form.Field name="zip">
                                                {(field) => (
                                                    <div>
                                                        <label
                                                            htmlFor={`${fid}-zip`}
                                                            className="mb-1 block text-xs font-medium text-muted-foreground"
                                                        >
                                                            ZIP
                                                        </label>
                                                        <input
                                                            id={`${fid}-zip`}
                                                            type="text"
                                                            value={
                                                                field.state
                                                                    .value
                                                            }
                                                            onChange={(e) =>
                                                                field.handleChange(
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            className={
                                                                inputClass
                                                            }
                                                        />
                                                    </div>
                                                )}
                                            </form.Field>
                                        </div>

                                        <form.Field name="dateOfBirth">
                                            {(field) => (
                                                <div>
                                                    <label
                                                        htmlFor={`${fid}-dateOfBirth`}
                                                        className="mb-1 block text-xs font-medium text-muted-foreground"
                                                    >
                                                        Date of Birth
                                                    </label>
                                                    <DatePicker
                                                        id={`${fid}-dateOfBirth`}
                                                        value={
                                                            field.state.value
                                                        }
                                                        onChange={(v) =>
                                                            field.handleChange(
                                                                v,
                                                            )
                                                        }
                                                    />
                                                </div>
                                            )}
                                        </form.Field>
                                    </div>
                                </Disclosure>
                            )}
                        </form.Subscribe>
                    </div>
                </div>

                {/* ── OCIA Details ── */}
                <div className="card-elevated p-5">
                    <h3 className="mb-3 flex items-center gap-2 text-base font-semibold leading-snug">
                        <Church size={16} className="text-muted-foreground" />
                        OCIA Details
                    </h3>
                    <div className="space-y-3">
                        <form.Field name="type">
                            {(field) => (
                                <div>
                                    <label
                                        htmlFor={`${fid}-type`}
                                        className="mb-1 block text-xs font-medium text-muted-foreground"
                                    >
                                        Type *
                                    </label>
                                    <Select
                                        value={field.state.value}
                                        onValueChange={(v) => {
                                            field.handleChange(
                                                v as Participant["type"],
                                            )
                                            form.setFieldValue(
                                                "currentStageId",
                                                "",
                                            )
                                        }}
                                    >
                                        <SelectTrigger
                                            id={`${fid}-type`}
                                            className="w-full rounded-lg"
                                        >
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {PARTICIPANT_TYPES.map((t) => (
                                                <SelectItem key={t} value={t}>
                                                    {PARTICIPANT_TYPE_LABELS[t]}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            )}
                        </form.Field>

                        <form.Subscribe selector={(s) => s.values.type}>
                            {(type) =>
                                type === "candidate" ? (
                                    <form.Field name="denominationOfOrigin">
                                        {(field) => (
                                            <div>
                                                <label
                                                    htmlFor={`${fid}-denomination`}
                                                    className="mb-1 block text-xs font-medium text-muted-foreground"
                                                >
                                                    Denomination of Origin
                                                </label>
                                                <input
                                                    id={`${fid}-denomination`}
                                                    type="text"
                                                    placeholder="e.g., Baptist, Lutheran"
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
                                ) : null
                            }
                        </form.Subscribe>

                        <form.Subscribe selector={(s) => s.values.type}>
                            {(selectedType) => {
                                const track = getTrackForType(selectedType)
                                const trackStages = (stages ?? []).filter(
                                    (s) => s.track === track,
                                )
                                const defaultLabel =
                                    trackStages[0]?.displayName ?? "First stage"
                                return (
                                    <form.Field name="currentStageId">
                                        {(field) => (
                                            <div>
                                                <label
                                                    htmlFor={`${fid}-startingStage`}
                                                    className="mb-1 block text-xs font-medium text-muted-foreground"
                                                >
                                                    Starting Stage
                                                </label>
                                                <Select
                                                    value={
                                                        field.state.value ||
                                                        "__default__"
                                                    }
                                                    onValueChange={(v) =>
                                                        field.handleChange(
                                                            v === "__default__"
                                                                ? ""
                                                                : v,
                                                        )
                                                    }
                                                >
                                                    <SelectTrigger
                                                        id={`${fid}-startingStage`}
                                                        className="w-full rounded-lg"
                                                    >
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="__default__">
                                                            Default (
                                                            {defaultLabel})
                                                        </SelectItem>
                                                        {trackStages.map(
                                                            (s) => (
                                                                <SelectItem
                                                                    key={s.id}
                                                                    value={s.id}
                                                                >
                                                                    {
                                                                        s.displayName
                                                                    }
                                                                </SelectItem>
                                                            ),
                                                        )}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                        )}
                                    </form.Field>
                                )
                            }}
                        </form.Subscribe>

                        <form.Subscribe
                            selector={(s) => ({
                                marriageStatus: s.values.marriageStatus,
                                sponsorId: s.values.sponsorId,
                            })}
                        >
                            {(vals) => (
                                <Disclosure
                                    label="More details"
                                    filledCount={
                                        [
                                            vals.marriageStatus,
                                            vals.sponsorId,
                                        ].filter(Boolean).length
                                    }
                                >
                                    <div className="space-y-3">
                                        <form.Field name="marriageStatus">
                                            {(field) => (
                                                <div>
                                                    <label
                                                        htmlFor={`${fid}-marriageStatus`}
                                                        className="mb-1 block text-xs font-medium text-muted-foreground"
                                                    >
                                                        Marriage Status
                                                    </label>
                                                    <Select
                                                        value={
                                                            field.state.value ||
                                                            "__none__"
                                                        }
                                                        onValueChange={(v) =>
                                                            field.handleChange(
                                                                v === "__none__"
                                                                    ? ""
                                                                    : v,
                                                            )
                                                        }
                                                    >
                                                        <SelectTrigger
                                                            id={`${fid}-marriageStatus`}
                                                            className="w-full rounded-lg"
                                                        >
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="__none__">
                                                                Not specified
                                                            </SelectItem>
                                                            {MARRIAGE_STATUSES.map(
                                                                (s) => (
                                                                    <SelectItem
                                                                        key={s}
                                                                        value={
                                                                            s
                                                                        }
                                                                    >
                                                                        {
                                                                            MARRIAGE_STATUS_LABELS[
                                                                                s
                                                                            ]
                                                                        }
                                                                    </SelectItem>
                                                                ),
                                                            )}
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                            )}
                                        </form.Field>

                                        <form.Field name="sponsorId">
                                            {(field) => (
                                                <div>
                                                    <label
                                                        htmlFor={`${fid}-sponsorId`}
                                                        className="mb-1 block text-xs font-medium text-muted-foreground"
                                                    >
                                                        Sponsor
                                                    </label>
                                                    <Select
                                                        value={
                                                            field.state.value ||
                                                            "__none__"
                                                        }
                                                        onValueChange={(v) =>
                                                            field.handleChange(
                                                                v === "__none__"
                                                                    ? ""
                                                                    : v,
                                                            )
                                                        }
                                                    >
                                                        <SelectTrigger
                                                            id={`${fid}-sponsorId`}
                                                            className="w-full rounded-lg"
                                                        >
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="__none__">
                                                                None assigned
                                                            </SelectItem>
                                                            {(
                                                                sponsors ?? []
                                                            ).map((s) => (
                                                                <SelectItem
                                                                    key={s.id}
                                                                    value={s.id}
                                                                >
                                                                    {
                                                                        s.firstName
                                                                    }{" "}
                                                                    {s.lastName}
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                            )}
                                        </form.Field>
                                    </div>
                                </Disclosure>
                            )}
                        </form.Subscribe>
                    </div>
                </div>

                {/* ── Notes & Requirements ── */}
                <div className="card-elevated p-5">
                    <h3 className="mb-3 flex items-center gap-2 text-base font-semibold leading-snug">
                        <Heart size={16} className="text-muted-foreground" />
                        Notes & Requirements
                    </h3>
                    <div className="space-y-3">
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
                                        placeholder="Initial observations, special circumstances..."
                                        value={field.state.value}
                                        onChange={(e) =>
                                            field.handleChange(e.target.value)
                                        }
                                        className={`${inputClass} resize-none`}
                                    />
                                </div>
                            )}
                        </form.Field>

                        <form.Subscribe
                            selector={(s) => ({
                                interview: s.values.interviewCompleted,
                                birthCert: s.values.birthCertificateProvided,
                            })}
                        >
                            {(vals) => (
                                <Disclosure
                                    label="Document checklist"
                                    filledCount={
                                        [vals.interview, vals.birthCert].filter(
                                            Boolean,
                                        ).length
                                    }
                                >
                                    <div className="space-y-2.5 rounded-lg border border-border/60 bg-muted/30 p-3">
                                        <form.Field name="interviewCompleted">
                                            {(field) => (
                                                <div className="flex items-center justify-between">
                                                    <div className="text-sm">
                                                        Initial Interview
                                                    </div>
                                                    <Switch
                                                        checked={
                                                            field.state.value
                                                        }
                                                        onCheckedChange={
                                                            field.handleChange
                                                        }
                                                    />
                                                </div>
                                            )}
                                        </form.Field>
                                        <form.Field name="birthCertificateProvided">
                                            {(field) => (
                                                <div className="flex items-center justify-between">
                                                    <div className="text-sm">
                                                        Birth Certificate
                                                    </div>
                                                    <Switch
                                                        checked={
                                                            field.state.value
                                                        }
                                                        onCheckedChange={
                                                            field.handleChange
                                                        }
                                                    />
                                                </div>
                                            )}
                                        </form.Field>
                                    </div>
                                </Disclosure>
                            )}
                        </form.Subscribe>
                    </div>
                </div>
            </div>
        </form>
    )
}
