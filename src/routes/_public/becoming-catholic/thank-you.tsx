import { createFileRoute, Link } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { NarthexColumn, NarthexFooter } from "@/components/public/narthex"
import { type Receipt, readReceipt } from "@/components/public/receipt"
import { PARISH } from "@/lib/public-parish"

/**
 * The confirmation.
 *
 * This is the last thing the visitor reads and it does more work than the hero.
 * It is a route, not a state flag, so Back and refresh both behave — the kiosk
 * puts eight screens in `useState` and that is why its Back button bypasses the
 * exit PIN.
 *
 * `noindex`: a confirmation page has no search value, and indexing it produces
 * the classic "I searched for the parish and landed on someone else's thank-you
 * page" confusion.
 */
export const Route = createFileRoute("/_public/becoming-catholic/thank-you")({
    head: () => ({
        meta: [
            { title: `Thank you — ${PARISH.name}` },
            { name: "robots", content: "noindex" },
        ],
    }),
    component: ThankYouPage,
})

function ThankYouPage() {
    // Read after mount, never during render: there is no sessionStorage on the
    // server, and a receipt read in a useState initialiser is a hydration
    // mismatch on the app's first SSR-critical route.
    const [receipt, setReceipt] = useState<Receipt | null>(null)
    useEffect(() => {
        setReceipt(readReceipt())
    }, [])

    return (
        <NarthexColumn>
            <main className="mx-auto max-w-[34rem] pt-24 pb-20">
                {/* Above the seal: nothing. */}
                <div className="flex justify-center">
                    <div className="narthex-seal" aria-hidden="true">
                        <span className="narthex-seal-ring" />
                        <span>M</span>
                    </div>
                </div>

                {/* The heading is deliberately SMALLER than the hero h1. The
                    confirmation is the quiet end of the page, not a louder
                    version of its beginning — escalating type here is what makes
                    a success screen feel like a sales funnel. */}
                <h1 className="animate-fade-up stagger-5 mt-10 text-center font-heading font-semibold text-foreground text-section">
                    Got it. Thank you
                    {receipt?.firstName ? `, ${receipt.firstName}` : ""}.
                </h1>

                <div className="animate-fade-up stagger-6 mt-6 space-y-5 text-lead text-muted-foreground leading-[1.65]">
                    <p>
                        Someone here is going to read this — an actual person,
                        at a desk, in this building. Not a form-letter, not an
                        autoresponder.
                    </p>
                    <p>
                        They'll write back to{" "}
                        {receipt?.contact ? (
                            <span className="font-medium text-foreground">
                                {receipt.contact}
                            </span>
                        ) : (
                            "the email address or phone number you gave us"
                        )}{" "}
                        to find a time to talk. If you don't hear anything in a
                        couple of weeks, please nudge us at{" "}
                        <a
                            className="font-medium text-foreground underline underline-offset-4"
                            href={`mailto:${PARISH.email}`}
                        >
                            {PARISH.email}
                        </a>{" "}
                        — occasionally a message goes astray, and we'd much
                        rather you chased us than assumed we weren't interested.
                    </p>
                    <p>
                        In the meantime you're welcome at any Mass. You don't
                        have to tell anyone why you're there, and nobody will
                        ask. Times are{" "}
                        <a
                            className="font-medium text-foreground underline underline-offset-4"
                            href={PARISH.massTimesUrl}
                        >
                            on the parish website
                        </a>
                        .
                    </p>
                    <p>
                        And if you thought of something after you hit send — you
                        usually do — just reply to the email when it comes.
                    </p>
                </div>

                {/* One secondary action, and it is a ghost text link. One gold
                    thing per screen: the accent only means "the action" if there
                    is exactly one of it, and on this screen the seal is it. */}
                <p className="animate-fade-up stagger-7 mt-10 text-center">
                    <a
                        className="text-muted-foreground text-sm underline-offset-4 hover:underline"
                        href={PARISH.websiteUrl}
                    >
                        Back to the parish website
                    </a>
                </p>

                <p className="mt-4 text-center text-muted-foreground/70 text-sm">
                    <Link
                        to="/becoming-catholic"
                        className="underline-offset-4 hover:underline"
                    >
                        Send another
                    </Link>
                </p>
            </main>

            <NarthexFooter />
        </NarthexColumn>
    )
}
