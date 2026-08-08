import type * as React from "react"
import { accentTokenFor } from "@/lib/liturgical-accent"
import { PARISH } from "@/lib/public-parish"
import { cn } from "@/lib/utils"

/**
 * The Narthex — the public layer.
 *
 * A distinct public shell built entirely from the existing token vocabulary.
 * One design system, two scales. The governing law, for this and every future
 * public page:
 *
 *   A public surface may add SCALE, AIR and ATMOSPHERE. It may not add a
 *   COLOUR, a TYPEFACE, an EASING CURVE, or a SHADOW.
 *
 * It exists because the app shell physically forbids the alternative, not
 * because a second aesthetic was wanted: `html` and `body` are
 * `overflow: hidden`, and the only scrolling element in the application is
 * `.content-panel`. `/login` and `/kiosk` escape that only because each fits in
 * exactly one viewport. A page with a hero, a multi-field form and an
 * expandable section will not. Given a shell has to exist, the choice is
 * between building it deliberately and building it by accident.
 */

type NarthexProps = {
    /** Today's liturgical colour, resolved server-side. Null renders gold. */
    accentColor?: string | null
    /**
     * Fades the clerestory band to 35% of its resting opacity. The page
     * visibly settles as the seal lands — small, cheap, and legible as *done*.
     */
    settled?: boolean
    children: React.ReactNode
}

export function Narthex({ accentColor, settled, children }: NarthexProps) {
    return (
        <div
            className="narthex"
            // Resolved per request, so the accent is correct on FIRST PAINT
            // with no client-side calendar computation and no one-frame flash
            // of the wrong colour. `--season-accent` already declares gold as
            // its default, so a null here is not a fallback bolted on at the
            // call site — it is simply not overriding anything.
            style={
                accentColor
                    ? ({
                          "--season-accent": accentTokenFor(accentColor),
                      } as React.CSSProperties)
                    : undefined
            }
        >
            <a
                href="#main"
                className="sr-only rounded-md bg-surface-1 px-4 py-2 font-semibold text-foreground text-sm shadow-[var(--shadow-md)] focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50"
            >
                Skip to the form
            </a>

            <div
                className="narthex-ribbon animate-atmos-in"
                aria-hidden="true"
            />
            <div
                className="narthex-ground animate-atmos-in"
                aria-hidden="true"
            />
            <div
                className="narthex-band animate-atmos-in"
                data-settled={settled ? "true" : undefined}
                aria-hidden="true"
            />

            {children}
        </div>
    )
}

/**
 * The three-track centred grid. The margin track holds the manuscript rule and
 * the hanging eyebrows; the text track is capped at 44rem, which is ~68
 * characters at `--text-lead` — the top of the comfortable range for a page
 * someone reads once, carefully.
 */
export function NarthexColumn({
    className,
    children,
}: {
    className?: string
    children: React.ReactNode
}) {
    return (
        <div className={cn("narthex-column", className)}>
            <div className="narthex-margin" aria-hidden="true" />
            <div className="narthex-main">{children}</div>
        </div>
    )
}

/**
 * A page section with its eyebrow hanging INTO the margin, outside the rule,
 * the way a manuscript's marginal glosses do. Below `lg` there is no margin
 * track to hang in, so the eyebrow moves inline above its section.
 */
export function NarthexSection({
    eyebrow,
    className,
    children,
    ...props
}: React.ComponentProps<"section"> & { eyebrow?: string }) {
    return (
        <section
            data-slot="narthex-section"
            className={cn("relative", className)}
            {...props}
        >
            {eyebrow && (
                <p className="narthex-hang mb-3 font-semibold text-2xs text-muted-foreground/70 uppercase tracking-[0.18em] lg:mb-0">
                    {eyebrow}
                </p>
            )}
            {children}
        </section>
    )
}

/**
 * The parish contact block. Appears at the foot of every public page so the
 * person who would rather call a human than fill a form always has the number
 * in front of them — letting them go that way is a success, not a leak.
 */
export function NarthexFooter() {
    return (
        <footer className="border-border/60 border-t pt-8 pb-16 text-muted-foreground text-sm sm:pb-20">
            <p className="font-heading text-base text-foreground">
                {PARISH.name}
            </p>
            <p className="mt-2">
                Questions about any of this? Email{" "}
                <a
                    className="font-medium text-foreground underline underline-offset-4"
                    href={`mailto:${PARISH.email}`}
                >
                    {PARISH.email}
                </a>{" "}
                or call{" "}
                <a
                    className="font-medium text-foreground underline underline-offset-4"
                    href={PARISH.phoneHref}
                >
                    {PARISH.phoneDisplay}
                </a>
                .
            </p>
            {/*
                Office hours accompany every invitation to phone. "Call us" on
                its own sends someone to a voicemail box at 7pm on a Saturday,
                which reads as the parish not answering.
            */}
            <p className="mt-1">
                The office is open {PARISH.officeHoursShort}.
            </p>
            <address className="mt-3 not-italic">
                {PARISH.address.street}
                <br />
                {PARISH.address.city}, {PARISH.address.state}{" "}
                {PARISH.address.zip}
            </address>
        </footer>
    )
}
