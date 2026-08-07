import type * as React from "react"
import { useId } from "react"
import { Label } from "#/components/ui/label"
import { cn } from "#/lib/utils"

/**
 * Props handed to the control. Spread them — they carry the id that binds the
 * label, the describedby that binds hint and error text, and the invalid state.
 */
export type FieldControlProps = {
    id: string
    "aria-describedby": string | undefined
    "aria-invalid": true | undefined
    required: boolean | undefined
}

type FormFieldProps = {
    label: React.ReactNode
    /** Helper text. Hidden while an error is showing. */
    hint?: React.ReactNode
    /** Error message. Announced via role="alert" and marks the control invalid. */
    error?: React.ReactNode
    required?: boolean
    /** Merged onto the wrapper. */
    className?: string
    /**
     * Bind to a caller-supplied id instead of a generated one. Use when an error
     * summary or a "jump to field" link needs a stable target. Defaults to
     * `useId()`, which is what makes the label association impossible to forget.
     */
    id?: string
    /**
     * Wrapper spacing utility. Defaults to `"space-y-1.5"`.
     *
     * Pass `false` when the call site already spaces its own parts — e.g. a label
     * carrying `mb-1` — so adopting this component costs zero visual change.
     */
    spacing?: string | false
    /**
     * Merged onto the `<Label>`. The 61 hand-rolled label sites this component
     * exists to absorb (BACKLOG A11Y-1/A11Y-2) do not all look alike; the most
     * common shape is `mb-1 block text-xs font-medium text-muted-foreground`.
     * `cn()` resolves the conflicts, so passing that string reproduces the
     * existing appearance exactly while gaining the `htmlFor` binding.
     */
    labelClassName?: string
    /** Merged onto the hint paragraph. */
    hintClassName?: string
    /** Merged onto the error paragraph. */
    errorClassName?: string
    children: (control: FieldControlProps) => React.ReactNode
}

/**
 * Label + control + hint/error with accessible wiring done structurally.
 *
 * A render prop rather than plain children on purpose: it is impossible to use
 * this component and forget to bind the label to the control. BACKLOG A11Y-2
 * exists because 62 of 67 labels in this codebase are bare `<label>` elements
 * with no `htmlFor`, so screen readers announce the input unlabelled.
 *
 *     <FormField label="Email" required error={errors.email}>
 *         {(control) => (
 *             <Input {...control} type="email" value={v} onChange={onChange} />
 *         )}
 *     </FormField>
 *
 * Adopting a site whose label is already styled, with no visual change:
 *
 *     <FormField
 *         label="Email"
 *         spacing={false}
 *         labelClassName="mb-1 block text-xs font-medium text-muted-foreground"
 *     >
 *         {(control) => <Input {...control} />}
 *     </FormField>
 */
export function FormField({
    label,
    hint,
    error,
    required,
    className,
    id: idProp,
    spacing = "space-y-1.5",
    labelClassName,
    hintClassName,
    errorClassName,
    children,
}: FormFieldProps) {
    const generatedId = useId()
    const id = idProp ?? generatedId
    const hintId = `${id}-hint`
    const errorId = `${id}-error`

    const describedBy =
        [error ? errorId : null, hint && !error ? hintId : null]
            .filter(Boolean)
            .join(" ") || undefined

    return (
        <div
            data-slot="form-field"
            className={cn(spacing || undefined, className)}
        >
            <Label htmlFor={id} className={labelClassName}>
                {label}
                {required && (
                    <>
                        <span aria-hidden="true" className="text-destructive">
                            *
                        </span>
                        <span className="sr-only">(required)</span>
                    </>
                )}
            </Label>

            {children({
                id,
                "aria-describedby": describedBy,
                "aria-invalid": error ? true : undefined,
                required: required || undefined,
            })}

            {hint && !error && (
                <p
                    id={hintId}
                    data-slot="form-field-hint"
                    className={cn(
                        "text-xs text-muted-foreground",
                        hintClassName,
                    )}
                >
                    {hint}
                </p>
            )}
            {error && (
                <p
                    id={errorId}
                    role="alert"
                    data-slot="form-field-error"
                    className={cn("text-xs text-destructive", errorClassName)}
                >
                    {error}
                </p>
            )}
        </div>
    )
}
