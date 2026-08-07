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
    className?: string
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
 */
export function FormField({
    label,
    hint,
    error,
    required,
    className,
    children,
}: FormFieldProps) {
    const id = useId()
    const hintId = `${id}-hint`
    const errorId = `${id}-error`

    const describedBy =
        [error ? errorId : null, hint && !error ? hintId : null]
            .filter(Boolean)
            .join(" ") || undefined

    return (
        <div className={cn("space-y-1.5", className)}>
            <Label htmlFor={id}>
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
                <p id={hintId} className="text-xs text-muted-foreground">
                    {hint}
                </p>
            )}
            {error && (
                <p
                    id={errorId}
                    role="alert"
                    className="text-xs text-destructive"
                >
                    {error}
                </p>
            )}
        </div>
    )
}
