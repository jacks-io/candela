import { useForm, useStore } from "@tanstack/react-form"
import { useNavigate } from "@tanstack/react-router"
import { Loader2 } from "lucide-react"
import type * as React from "react"
import { useCallback, useEffect, useId, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { Disclosure } from "@/components/ui/disclosure"
import { ErrorState } from "@/components/ui/error-state"
import { FormField } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useDraft } from "@/hooks/use-draft"
import { PARISH } from "@/lib/public-parish"
import {
    DRAFT_PERSIST_KEYS,
    INQUIRY_DEFAULTS,
    INQUIRY_ERRORS,
    INQUIRY_FIELD_LABELS,
    INQUIRY_FIELD_ORDER,
    type InquiryErrors,
    type InquiryValues,
    validateInquiry,
} from "@/lib/schemas/inquiry"
import {
    issueInquiryFormToken,
    submitInquiry,
} from "@/lib/server/submit-inquiry"
import { cn } from "@/lib/utils"
import { writeReceipt } from "./receipt"

/* ────────────────────────────────────────────────────────────────────────────
   SUBMISSION

   The browser never talks to Supabase from this route. The anon key ships in
   the client bundle, and `inquiries` is closed to `anon` entirely — no grant,
   no policy, no EXECUTE on `submit_inquiry()` (README.md D4 / C1). Everything
   goes through the `submitInquiry` server function, which owns the honeypot,
   the signed dwell token, the rate limiter and the server-derived tenancy.

   This component's only security responsibilities are to carry the token and
   to render the honeypot. It must never decide anything.
   ──────────────────────────────────────────────────────────────────────────── */

/**
 * Padding on the server's dwell floor.
 *
 * The floor is measured server-side from the moment the token was issued; we
 * measure from the moment we received it, which is strictly later. So waiting
 * `floor + margin` on our clock guarantees the server's own elapsed time has
 * passed, with no agreement between the two clocks required. The margin only
 * covers the round trip.
 *
 * This exists so a fast, confident human — autofill, a returning draft, one
 * tap — is not silently swallowed by a control aimed at scripts.
 */
const DWELL_MARGIN_MS = 300

type IssuedToken = {
    formToken: string
    dwellFloorMs: number
    receivedAt: number
}

/**
 * A refusal the server explained, as opposed to a connection that dropped.
 * Carries copy the user can act on.
 */
class SubmitRejected extends Error {}

const CLOSED_MESSAGE =
    "Sign-ups aren't open at the moment — that's on our calendar, not on anything you did. Please call or email the parish office and someone will tell you when the next group starts."

const UNAVAILABLE_MESSAGE =
    "Something went wrong on our end, not yours. Your answers are still on this page. Try again in a moment, or email us and we'll take it from there."

const DROPPED_MESSAGE =
    "That didn't send — it looks like the connection dropped. Your answers are still here. Try again?"

/* ──────────────────────────────────────────────────────────────────────────── */

type Choice = { value: string; label: string; hint?: string }

const BAPTIZED_CHOICES: Choice[] = [
    { value: "yes", label: "Yes" },
    { value: "no", label: "No" },
    { value: "unsure", label: "I'm not sure" },
]

const BAPTISM_PLACE_CHOICES: Choice[] = [
    { value: "catholic", label: "In a Catholic church" },
    {
        value: "other_christian",
        label: "In another Christian church — Lutheran, Baptist, Methodist, Orthodox, Anglican, Presbyterian, non-denominational, or another",
    },
    { value: "unsure", label: "I'm not sure which" },
]

const ADULT_CHOICES: Choice[] = [
    { value: "yes", label: "Yes, I'm 18 or older" },
    { value: "no", label: "No, I'm under 18" },
]

const MASS_BEFORE_CHOICES: Choice[] = [
    { value: "yes", label: "Yes" },
    { value: "no", label: "No" },
    { value: "unsure", label: "Not sure" },
]

/**
 * A radio set as a `<fieldset>` with a real `<legend>`, and every option
 * labelled through `ui/label`. Native radios on purpose: arrow-key roving
 * focus, screen-reader group semantics and form association all come free, and
 * `accent-color` is the only styling a public form needs.
 *
 * The error is attached to the group ONCE and announced once, rather than
 * repeated under every option.
 */
function ChoiceGroup({
    name,
    legend,
    gloss,
    choices,
    value,
    onChange,
    error,
    idPrefix,
    required,
}: {
    name: string
    legend: React.ReactNode
    gloss?: React.ReactNode
    choices: Choice[]
    value: string
    onChange: (next: string) => void
    error?: string
    idPrefix: string
    required?: boolean
}) {
    const glossId = `${idPrefix}-gloss`
    const errorId = `${idPrefix}-error`
    const describedBy =
        [gloss ? glossId : null, error ? errorId : null]
            .filter(Boolean)
            .join(" ") || undefined

    return (
        // `aria-required` belongs on the radios, not on the group: a
        // `<fieldset>` has role `group`, which does not support it.
        <fieldset
            aria-describedby={describedBy}
            aria-invalid={error ? true : undefined}
        >
            <legend className="font-heading font-semibold text-foreground text-xl">
                {legend}
            </legend>
            {gloss && (
                <p id={glossId} className="mt-1 text-muted-foreground text-sm">
                    {gloss}
                </p>
            )}

            <div className="mt-3 space-y-2">
                {choices.map((choice, index) => {
                    const id = `${idPrefix}-${choice.value}`
                    return (
                        <Label
                            key={choice.value}
                            htmlFor={id}
                            className="narthex-choice font-normal text-base"
                        >
                            <input
                                type="radio"
                                id={id}
                                name={name}
                                value={choice.value}
                                checked={value === choice.value}
                                required={required || undefined}
                                onChange={() => onChange(choice.value)}
                                // Focus target for the error summary.
                                data-first={index === 0 ? "true" : undefined}
                            />
                            <span>{choice.label}</span>
                        </Label>
                    )
                })}
            </div>

            {error && (
                <p
                    id={errorId}
                    role="alert"
                    className="mt-2 text-destructive text-sm"
                >
                    {error}
                </p>
            )}
        </fieldset>
    )
}

/**
 * A quiet line that answers a question the visitor was afraid to be judged for.
 * Announced politely — it is reassurance, not an alert.
 */
function Reassurance({ children }: { children: React.ReactNode }) {
    return (
        <p
            aria-live="polite"
            className="mt-3 border-gold/40 border-l-2 py-1 pl-3 text-muted-foreground text-sm"
        >
            {children}
        </p>
    )
}

function fieldFocusId(prefix: string, key: string): string {
    switch (key) {
        case "contactGroup":
            return `${prefix}-email`
        case "baptized":
            return `${prefix}-baptized-yes`
        case "baptismPlace":
            return `${prefix}-baptismPlace-catholic`
        case "isAdult":
            return `${prefix}-isAdult-yes`
        default:
            return `${prefix}-${key}`
    }
}

export function SignupForm() {
    const navigate = useNavigate()
    const prefix = useId()
    const summaryRef = useRef<HTMLDivElement>(null)

    const [submitAttempted, setSubmitAttempted] = useState(false)
    const [submitError, setSubmitError] = useState<string | null>(null)
    const [isSending, setIsSending] = useState(false)
    const [nameEcho, setNameEcho] = useState("")
    const [startOverOpen, setStartOverOpen] = useState(false)
    const [whisperShown, setWhisperShown] = useState(false)

    const draft = useDraft<InquiryValues>(
        "becoming-catholic",
        DRAFT_PERSIST_KEYS,
    )

    // The honeypot is read from the DOM rather than from form state so it
    // never enters the draft, never re-renders anything, and stays invisible
    // to anyone reading the component's data flow.
    const honeypotRef = useRef<HTMLInputElement>(null)
    const tokenRef = useRef<IssuedToken | null>(null)

    const requestToken = useCallback(async (): Promise<IssuedToken> => {
        const issued = await issueInquiryFormToken()
        const next: IssuedToken = { ...issued, receivedAt: Date.now() }
        tokenRef.current = next
        return next
    }, [])

    // Fetched on mount, not rendered into the HTML: a token baked into a page
    // a CDN can cache would hand every visitor the same submission id and the
    // same long-expired clock.
    useEffect(() => {
        requestToken().catch(() => {
            // Non-fatal here. Submitting retries once and surfaces a real
            // error if that fails too — far better than posting without a
            // token, which the server silently discards.
        })
    }, [requestToken])

    const sendInquiry = useCallback(
        async (value: InquiryValues): Promise<void> => {
            const issued = tokenRef.current ?? (await requestToken())

            const waitMs =
                issued.dwellFloorMs +
                DWELL_MARGIN_MS -
                (Date.now() - issued.receivedAt)
            if (waitMs > 0) {
                await new Promise((resolve) => setTimeout(resolve, waitMs))
            }

            const result = await submitInquiry({
                data: {
                    ...value,
                    formToken: issued.formToken,
                    website: honeypotRef.current?.value ?? "",
                },
            })

            if (!result.ok) {
                throw new SubmitRejected(
                    result.code === "signups_closed"
                        ? CLOSED_MESSAGE
                        : UNAVAILABLE_MESSAGE,
                )
            }
        },
        [requestToken],
    )

    const form = useForm({
        defaultValues: INQUIRY_DEFAULTS,
        onSubmit: async ({ value }) => {
            await sendInquiry(value)
        },
    })

    const values = useStore(form.store, (state) => state.values)

    // Validation is "reward early, punish late": nothing at all before the
    // first submit — a red "Email is required" the instant someone tabs out of
    // an empty field is the interrogation feeling in miniature. After a failed
    // submit the errors recompute from live values, so each one clears the
    // moment it is fixed and never comes back to punish.
    const errors: InquiryErrors = submitAttempted ? validateInquiry(values) : {}

    // Restore a draft silently, once. Not a modal: a stranger returning to a
    // form should not be interrogated about their own draft.
    const restored = draft.restored
    useEffect(() => {
        if (!restored) return
        form.reset({ ...INQUIRY_DEFAULTS, ...restored })
    }, [restored, form])

    // Persist on change. Consent is not in the allow-list — it must be given,
    // not remembered.
    useEffect(() => {
        draft.save(values)
    }, [values, draft])

    // The saved-draft whisper appears ONCE, after two fields have content, and
    // never again. A save indicator that blinks on every keystroke is anxiety,
    // not reassurance.
    const filledCoreCount = [
        values.firstName,
        values.lastName,
        values.email,
        values.phone,
        values.message,
    ].filter((v) => v.trim().length > 0).length
    useEffect(() => {
        if (filledCoreCount >= 2) setWhisperShown(true)
    }, [filledCoreCount])

    // `setFieldValue` is typed per key, which a single setter over a
    // heterogeneous shape cannot express. The narrowing is done by
    // `InquiryValues` at the call sites instead.
    const set = useCallback(
        (key: keyof InquiryValues, value: string | boolean) => {
            const setField = form.setFieldValue as (
                key: string,
                value: string | boolean,
            ) => void
            setField(key, value)
        },
        [form],
    )

    const textField = useCallback(
        (key: keyof InquiryValues) => ({
            id: `${prefix}-${key}`,
            value: String(values[key] ?? ""),
            onChange: (
                event: React.ChangeEvent<
                    HTMLInputElement | HTMLTextAreaElement
                >,
            ) => set(key, event.target.value),
        }),
        [prefix, values, set],
    )

    const summaryItems = INQUIRY_FIELD_ORDER.filter((key) => errors[key]).map(
        (key) => ({ key, message: errors[key] as string }),
    )

    async function handleSubmit(event: React.FormEvent) {
        event.preventDefault()
        event.stopPropagation()
        setSubmitAttempted(true)
        setSubmitError(null)

        const found = validateInquiry(form.store.state.values)
        if (Object.keys(found).length > 0) {
            // Focus the summary heading rather than the first field, so a
            // screen-reader user hears "three things need your attention"
            // before being teleported into an input.
            requestAnimationFrame(() => summaryRef.current?.focus())
            return
        }

        setIsSending(true)
        try {
            await form.handleSubmit()
            const submitted = form.store.state.values
            writeReceipt({
                firstName:
                    submitted.preferredName.trim() ||
                    submitted.firstName.trim(),
                contact: submitted.email.trim() || submitted.phone.trim(),
            })
            // Cleared ONLY on confirmed success. Never on submit, never on
            // navigate, never in a `finally`.
            draft.clear()
            await navigate({ to: "/becoming-catholic/thank-you" })
        } catch (error) {
            // A refusal the server explained keeps its own copy. Anything else
            // is a dropped connection, and saying so is more useful — and more
            // honest — than blaming "our end" for the user's train tunnel.
            setSubmitError(
                error instanceof SubmitRejected
                    ? error.message
                    : DROPPED_MESSAGE,
            )
        } finally {
            setIsSending(false)
        }
    }

    const optionalFilledCount = [
        values.preferredName,
        values.city,
        values.language,
        values.contactTime,
        values.heardFrom,
        values.massBefore,
        values.churchBackground,
    ].filter((v) => v.trim().length > 0).length

    return (
        <>
            <form noValidate onSubmit={handleSubmit}>
                {/* The honeypot.

                    Positioned off-screen rather than `display: none` — the
                    cruder bots skip anything the CSS hides outright, and this
                    field only earns its keep if they fill it in.

                    `aria-hidden` and `tabIndex={-1}` keep it out of the
                    screen-reader tree and out of the tab order, so no human
                    can reach it by accident. `autoComplete="off"` stops a
                    browser's own autofill from tripping it, which would fail a
                    genuine submission silently. */}
                <div
                    aria-hidden="true"
                    style={{
                        position: "absolute",
                        left: "-9999px",
                        width: "1px",
                        height: "1px",
                        overflow: "hidden",
                    }}
                >
                    <label htmlFor={`${prefix}-website`}>
                        Leave this field empty
                        <input
                            ref={honeypotRef}
                            id={`${prefix}-website`}
                            name="website"
                            type="text"
                            defaultValue=""
                            tabIndex={-1}
                            autoComplete="off"
                        />
                    </label>
                </div>

                {/* The error summary. Rendered only after a failed submit. */}
                {summaryItems.length > 0 && (
                    <div
                        ref={summaryRef}
                        tabIndex={-1}
                        role="alert"
                        className="mb-[var(--space-group)] rounded-[var(--radius-card)] border border-destructive/30 bg-destructive/5 p-4"
                    >
                        <p className="font-semibold text-foreground text-sm">
                            {INQUIRY_ERRORS.summaryHeading}
                        </p>
                        <ul className="mt-2 space-y-1">
                            {summaryItems.map((item) => (
                                <li key={item.key}>
                                    <button
                                        type="button"
                                        className="text-left text-destructive text-sm underline underline-offset-4"
                                        onClick={() => {
                                            document
                                                .getElementById(
                                                    fieldFocusId(
                                                        prefix,
                                                        item.key,
                                                    ),
                                                )
                                                ?.focus()
                                        }}
                                    >
                                        {INQUIRY_FIELD_LABELS[item.key] ??
                                            item.key}{" "}
                                        — {item.message}
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                {draft.isRestored && (
                    <div className="mb-[var(--space-group)] flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[var(--radius-card)] bg-surface-2 px-4 py-3">
                        <p className="text-muted-foreground text-sm">
                            We kept what you started.
                        </p>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setStartOverOpen(true)}
                        >
                            Start over
                        </Button>
                    </div>
                )}

                {/* Fields stay in the DOM and stay editable while sending —
                    visually sealed, not disabled-grey. */}
                <div
                    className={cn(
                        "space-y-[var(--space-group)] transition-opacity duration-200",
                        isSending && "pointer-events-none opacity-55",
                    )}
                >
                    {/* ── Who you are ── */}
                    <div className="space-y-[var(--space-field)]">
                        <div className="grid gap-[var(--space-field)] sm:grid-cols-2">
                            <FormField
                                label="First name"
                                id={`${prefix}-firstName`}
                                error={errors.firstName}
                                labelClassName="font-semibold text-foreground text-sm"
                            >
                                {(control) => (
                                    <Input
                                        {...control}
                                        {...textField("firstName")}
                                        required
                                        className="narthex-field"
                                        autoComplete="given-name"
                                        onBlur={(event) =>
                                            setNameEcho(
                                                event.target.value.trim(),
                                            )
                                        }
                                    />
                                )}
                            </FormField>

                            <FormField
                                label="Last name"
                                id={`${prefix}-lastName`}
                                error={errors.lastName}
                                labelClassName="font-semibold text-foreground text-sm"
                            >
                                {(control) => (
                                    <Input
                                        {...control}
                                        {...textField("lastName")}
                                        required
                                        className="narthex-field"
                                        autoComplete="family-name"
                                    />
                                )}
                            </FormField>
                        </div>

                        {/* The name echo. On blur only — a label that mutates
                            while you type is unsettling, not delightful. */}
                        {nameEcho.length >= 2 && (
                            <p
                                aria-live="polite"
                                className="text-muted-foreground text-sm"
                            >
                                Good to meet you, {nameEcho}.
                            </p>
                        )}
                    </div>

                    {/* ── How to reach you: validated as a GROUP ── */}
                    <fieldset
                        aria-describedby={
                            errors.contactGroup
                                ? `${prefix}-contactGroup-error`
                                : undefined
                        }
                        aria-invalid={errors.contactGroup ? true : undefined}
                        className="space-y-[var(--space-field)]"
                    >
                        <legend className="font-heading font-semibold text-foreground text-xl">
                            How should we reach you?
                        </legend>
                        <p className="text-muted-foreground text-sm">
                            One of these is enough — whichever you'd rather.
                        </p>

                        {errors.contactGroup && (
                            <p
                                id={`${prefix}-contactGroup-error`}
                                role="alert"
                                className="text-destructive text-sm"
                            >
                                {errors.contactGroup}
                            </p>
                        )}

                        <FormField
                            label="Email"
                            id={`${prefix}-email`}
                            hint="This is how we'll reach you unless you tell us otherwise."
                            error={errors.email}
                            labelClassName="font-semibold text-foreground text-sm"
                        >
                            {(control) => (
                                <Input
                                    {...control}
                                    {...textField("email")}
                                    type="email"
                                    inputMode="email"
                                    autoComplete="email"
                                    className="narthex-field"
                                />
                            )}
                        </FormField>

                        <FormField
                            label="Phone"
                            id={`${prefix}-phone`}
                            hint="Some people would much rather get a call than an email."
                            error={errors.phone}
                            labelClassName="font-semibold text-foreground text-sm"
                        >
                            {(control) => (
                                <Input
                                    {...control}
                                    {...textField("phone")}
                                    type="tel"
                                    inputMode="tel"
                                    autoComplete="tel"
                                    className="narthex-field"
                                />
                            )}
                        </FormField>
                    </fieldset>

                    {/* ── Baptism ──
                        The hardest copy in the feature. "Have you been
                        baptized?" — not "What is your baptismal status?", not
                        "Are you a Christian?". Baptism is a fact about an
                        event; Christianity is a claim about a person, and only
                        the first is ours to ask on a form. */}
                    <div className="space-y-[var(--space-field)]">
                        <ChoiceGroup
                            name={`${prefix}-baptized`}
                            idPrefix={`${prefix}-baptized`}
                            legend="Have you been baptized?"
                            gloss="Baptism is the ceremony with water — in any Christian church, at any age. If it happened when you were a baby you may only know because someone told you."
                            choices={BAPTIZED_CHOICES}
                            value={values.baptized}
                            onChange={(next) => {
                                set("baptized", next)
                                if (next !== "yes") set("baptismPlace", "")
                            }}
                            error={errors.baptized}
                            required
                        />

                        {/* "No" gets a warm one-liner and NO follow-up. The
                            person with the least religious background gets the
                            least interrogation — that restraint is the copy. */}
                        {values.baptized === "no" && (
                            <Reassurance>
                                Good to know — that's where a lot of people
                                start, and it's the most straightforward path
                                there is.
                            </Reassurance>
                        )}

                        {values.baptized === "unsure" && (
                            <Reassurance>
                                That's completely normal, and a very common
                                answer. We'll help you find out — a lot of
                                people don't know.
                            </Reassurance>
                        )}

                        {values.baptized === "yes" && (
                            <div className="space-y-[var(--space-field)]">
                                <ChoiceGroup
                                    name={`${prefix}-baptismPlace`}
                                    idPrefix={`${prefix}-baptismPlace`}
                                    legend="Where were you baptized?"
                                    choices={BAPTISM_PLACE_CHOICES}
                                    value={values.baptismPlace}
                                    onChange={(next) =>
                                        set("baptismPlace", next)
                                    }
                                    error={errors.baptismPlace}
                                    required
                                />
                            </div>
                        )}

                        {(values.baptized === "yes" ||
                            values.baptized === "unsure") && (
                            <div className="space-y-[var(--space-field)]">
                                <FormField
                                    label="Anything you remember about it?"
                                    id={`${prefix}-baptismDetails`}
                                    hint="A church name, a town, roughly what year, whose idea it was. Anything at all helps — and if you have nothing, that's genuinely fine."
                                    error={errors.baptismDetails}
                                    labelClassName="font-semibold text-foreground text-sm"
                                >
                                    {(control) => (
                                        <Textarea
                                            {...control}
                                            {...textField("baptismDetails")}
                                            rows={3}
                                            className="narthex-field narthex-field-multiline"
                                        />
                                    )}
                                </FormField>

                                {/* The single most anxiety-reducing control on
                                    the page: it normalises the gap and transfers
                                    the work from the anxious person to the
                                    institution. */}
                                <div>
                                    <Label
                                        htmlFor={`${prefix}-noCertificate`}
                                        className="narthex-choice font-normal text-base"
                                    >
                                        <input
                                            type="checkbox"
                                            id={`${prefix}-noCertificate`}
                                            checked={values.noCertificate}
                                            aria-describedby={`${prefix}-noCertificate-hint`}
                                            onChange={(event) =>
                                                set(
                                                    "noCertificate",
                                                    event.target.checked,
                                                )
                                            }
                                        />
                                        <span>
                                            I don't have a baptism certificate.
                                        </span>
                                    </Label>
                                    <p
                                        id={`${prefix}-noCertificate-hint`}
                                        className="mt-1 pl-3 text-muted-foreground text-sm"
                                    >
                                        Most people don't. Tracking one down is
                                        our job, not yours, and we're good at
                                        it.
                                    </p>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* ── The message. Stays in core deliberately: it is where
                        "I'm nervous" arrives. ── */}
                    <FormField
                        label={
                            <>
                                Anything you'd like us to know, or anything you
                                want to ask?
                                <span className="font-semibold text-2xs text-muted-foreground/70 uppercase tracking-[0.18em]">
                                    Optional
                                </span>
                            </>
                        }
                        id={`${prefix}-message`}
                        hint="A sentence is fine. So is nothing. So is three paragraphs — someone will read all of it."
                        error={errors.message}
                        labelClassName="font-semibold text-foreground text-sm"
                    >
                        {(control) => (
                            <Textarea
                                {...control}
                                {...textField("message")}
                                rows={4}
                                className="narthex-field narthex-field-multiline"
                            />
                        )}
                    </FormField>

                    {/* ── Age, and the guardian branch ── */}
                    <div className="space-y-[var(--space-field)]">
                        <ChoiceGroup
                            name={`${prefix}-isAdult`}
                            idPrefix={`${prefix}-isAdult`}
                            legend="Are you 18 or older?"
                            gloss="The group looks a little different for someone under 18, so we ask up front. Nothing here is a gate."
                            choices={ADULT_CHOICES}
                            value={values.isAdult}
                            onChange={(next) => set("isAdult", next)}
                            error={errors.isAdult}
                            required
                        />

                        {values.isAdult === "no" && (
                            <div className="space-y-[var(--space-field)] border-gold/40 border-l-2 pl-4">
                                <p className="text-muted-foreground text-sm">
                                    Then we'll want to talk with a parent or
                                    guardian too — that's the only difference.
                                </p>
                                <FormField
                                    label="Parent or guardian's name"
                                    id={`${prefix}-guardianName`}
                                    error={errors.guardianName}
                                    labelClassName="font-semibold text-foreground text-sm"
                                >
                                    {(control) => (
                                        <Input
                                            {...control}
                                            {...textField("guardianName")}
                                            required
                                            className="narthex-field"
                                        />
                                    )}
                                </FormField>
                                <FormField
                                    label="How can we reach them?"
                                    id={`${prefix}-guardianContact`}
                                    hint="An email address or a phone number."
                                    error={errors.guardianContact}
                                    labelClassName="font-semibold text-foreground text-sm"
                                >
                                    {(control) => (
                                        <Input
                                            {...control}
                                            {...textField("guardianContact")}
                                            required
                                            className="narthex-field"
                                        />
                                    )}
                                </FormField>
                                <FormField
                                    label={
                                        <>
                                            What's their relationship to you?
                                            <span className="font-semibold text-2xs text-muted-foreground/70 uppercase tracking-[0.18em]">
                                                Optional
                                            </span>
                                        </>
                                    }
                                    id={`${prefix}-guardianRelationship`}
                                    labelClassName="font-semibold text-foreground text-sm"
                                >
                                    {(control) => (
                                        <Input
                                            {...control}
                                            {...textField(
                                                "guardianRelationship",
                                            )}
                                            className="narthex-field"
                                        />
                                    )}
                                </FormField>
                            </div>
                        )}
                    </div>

                    {/* ── One collapsed disclosure. Not three: three collapsed
                        rows read as three chores. ── */}
                    <Disclosure
                        label="A little more, if you'd like"
                        filledCount={optionalFilledCount}
                        className="narthex-disclosure mt-0"
                        triggerClassName="min-h-11 py-2 text-base text-foreground"
                        badgeClassName="text-2xs"
                    >
                        <div className="space-y-[var(--space-field)] pb-4">
                            <p className="text-muted-foreground text-sm">
                                None of this is required, and leaving it blank
                                costs you nothing. It just means the first
                                conversation can start further along instead of
                                covering ground you've already covered.
                            </p>

                            <FormField
                                label="What should we call you?"
                                id={`${prefix}-preferredName`}
                                hint="If it's not the name above."
                                labelClassName="font-semibold text-foreground text-sm"
                            >
                                {(control) => (
                                    <Input
                                        {...control}
                                        {...textField("preferredName")}
                                        autoComplete="nickname"
                                        className="narthex-field"
                                    />
                                )}
                            </FormField>

                            <FormField
                                label="Town or neighborhood"
                                id={`${prefix}-city`}
                                hint="Helps us suggest a meeting time you can actually get to."
                                labelClassName="font-semibold text-foreground text-sm"
                            >
                                {(control) => (
                                    <Input
                                        {...control}
                                        {...textField("city")}
                                        autoComplete="address-level2"
                                        className="narthex-field"
                                    />
                                )}
                            </FormField>

                            <FormField
                                label="Language you'd prefer"
                                id={`${prefix}-language`}
                                hint="We run in English. If you'd rather talk in another language, say so and we'll find someone."
                                labelClassName="font-semibold text-foreground text-sm"
                            >
                                {(control) => (
                                    <Input
                                        {...control}
                                        {...textField("language")}
                                        className="narthex-field"
                                    />
                                )}
                            </FormField>

                            <FormField
                                label="Best time to reach you"
                                id={`${prefix}-contactTime`}
                                hint={'"Evenings after 7" is plenty.'}
                                labelClassName="font-semibold text-foreground text-sm"
                            >
                                {(control) => (
                                    <Input
                                        {...control}
                                        {...textField("contactTime")}
                                        className="narthex-field"
                                    />
                                )}
                            </FormField>

                            <FormField
                                label="How did you hear about us?"
                                id={`${prefix}-heardFrom`}
                                hint="Genuinely just curious — it helps us know what's working."
                                labelClassName="font-semibold text-foreground text-sm"
                            >
                                {(control) => (
                                    <Input
                                        {...control}
                                        {...textField("heardFrom")}
                                        className="narthex-field"
                                    />
                                )}
                            </FormField>

                            <ChoiceGroup
                                name={`${prefix}-massBefore`}
                                idPrefix={`${prefix}-massBefore`}
                                legend={
                                    <span className="font-semibold text-foreground text-sm">
                                        Have you been to Mass at {PARISH.name}{" "}
                                        before?
                                    </span>
                                }
                                choices={MASS_BEFORE_CHOICES}
                                value={values.massBefore}
                                onChange={(next) => set("massBefore", next)}
                            />

                            <FormField
                                label="Anything about your church background?"
                                id={`${prefix}-churchBackground`}
                                hint="Where you grew up, what you were raised with, or nothing at all."
                                error={errors.churchBackground}
                                labelClassName="font-semibold text-foreground text-sm"
                            >
                                {(control) => (
                                    <Textarea
                                        {...control}
                                        {...textField("churchBackground")}
                                        rows={3}
                                        className="narthex-field narthex-field-multiline"
                                    />
                                )}
                            </FormField>

                            {/* A public form must not enumerate marital
                                statuses. One reassurance, no input attached. */}
                            <div className="rounded-[var(--radius-card)] bg-surface-1 p-4">
                                <p className="text-muted-foreground text-sm">
                                    <span className="font-semibold text-foreground">
                                        About marriage —
                                    </span>{" "}
                                    you don't need to explain any of it here.
                                    Bring it up whenever you're ready — it's a
                                    conversation, not a verdict.
                                </p>
                            </div>
                        </div>
                    </Disclosure>

                    {/* ── Consent ── */}
                    <div className="space-y-2">
                        <Label
                            htmlFor={`${prefix}-consent`}
                            className={cn(
                                "narthex-choice font-normal text-base",
                                errors.consent && "border-destructive",
                            )}
                        >
                            <input
                                type="checkbox"
                                id={`${prefix}-consent`}
                                checked={values.consent}
                                required
                                aria-invalid={errors.consent ? true : undefined}
                                aria-describedby={
                                    errors.consent
                                        ? `${prefix}-consent-error`
                                        : undefined
                                }
                                onChange={(event) =>
                                    set("consent", event.target.checked)
                                }
                            />
                            <span>
                                The parish staff who run the programme may keep
                                this and get in touch with me.
                            </span>
                        </Label>
                        {errors.consent && (
                            <p
                                id={`${prefix}-consent-error`}
                                role="alert"
                                className="text-destructive text-sm"
                            >
                                {errors.consent}
                            </p>
                        )}
                    </div>
                </div>

                {/* ── Submit ── */}
                <div className="mt-[var(--space-group)] space-y-4">
                    {submitError && (
                        <ErrorState
                            title="We couldn't send that."
                            description={submitError}
                            contact={
                                <>
                                    Or email{" "}
                                    <a href={`mailto:${PARISH.email}`}>
                                        {PARISH.email}
                                    </a>{" "}
                                    and it'll reach the same person.
                                </>
                            }
                        />
                    )}

                    {/* Never disabled for validation. A grey button with no
                        message is a known dead end for a non-technical reader;
                        pressing it produces the summary instead. */}
                    <Button
                        type="submit"
                        size="touch"
                        disabled={isSending}
                        className="h-[3.25rem] w-full min-w-64 bg-gold font-semibold text-base text-gold-foreground tracking-[0.01em] shadow-[var(--shadow-md)] hover:bg-gold-hover hover:shadow-glow-gold sm:w-auto"
                    >
                        {isSending && (
                            <Loader2
                                aria-hidden="true"
                                className="animate-spin"
                            />
                        )}
                        {isSending
                            ? "Sending…"
                            : submitError
                              ? "Try sending again"
                              : "Send this to the parish"}
                    </Button>

                    {whisperShown && (
                        <p className="text-muted-foreground text-sm">
                            Saved on this device. You can close this and come
                            back.
                        </p>
                    )}

                    <p aria-live="polite" className="sr-only">
                        {isSending ? "Sending your message to the parish." : ""}
                        {submitError ? "We could not send your message." : ""}
                    </p>
                </div>
            </form>

            {/* Radix, with a focus trap, Escape and focus return — never a
                hand-rolled `fixed inset-0` overlay. */}
            <ConfirmDialog
                open={startOverOpen}
                onOpenChange={setStartOverOpen}
                title="Clear everything and start over?"
                description="This removes what we kept on this device. It doesn't send anything, and it can't be undone."
                confirmLabel="Yes, start over"
                cancelLabel="Keep it"
                destructive
                onConfirm={() => {
                    form.reset(INQUIRY_DEFAULTS)
                    draft.clear()
                    setSubmitAttempted(false)
                    setSubmitError(null)
                    setNameEcho("")
                }}
            />
        </>
    )
}
