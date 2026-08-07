import { createFileRoute, useLoaderData } from "@tanstack/react-router"
import {
    NarthexColumn,
    NarthexFooter,
    NarthexSection,
} from "@/components/public/narthex"
import { SignupForm } from "@/components/public/signup-form"
import { seasonalLineFor } from "@/lib/liturgical-accent"
import { PARISH, PUBLIC_SITE_URL } from "@/lib/public-parish"

const TITLE = `Becoming Catholic — ${PARISH.name}`
const DESCRIPTION =
    "Wondering about the Catholic Church? Tell us a little about yourself and someone at St. Michael Parish will get in touch. No commitment, no cost, and no question is too basic."
const CANONICAL = `${PUBLIC_SITE_URL}/becoming-catholic`

/**
 * The one page at this parish that a stranger can reach without an account.
 *
 * The nav label, the URL, the `<title>` and the `h1` are all the same three
 * words, which is what makes a page feel trustworthy in a search result. And
 * "Becoming" is a process, not a status — it accommodates the person who has
 * not decided anything.
 *
 * Composition note: the hero is NOT a full viewport, and the reassurance
 * content sits BELOW the form rather than above it. The entire purpose of this
 * page is the form; a hero that hides it is a hero that failed. The person who
 * is ready never scrolls past the form, and the person who needs convincing
 * scrolls and finds everything.
 */
export const Route = createFileRoute("/_public/becoming-catholic/")({
    head: () => ({
        meta: [
            { title: TITLE },
            { name: "description", content: DESCRIPTION },
            { name: "robots", content: "index,follow" },
            { property: "og:type", content: "website" },
            { property: "og:title", content: TITLE },
            { property: "og:description", content: DESCRIPTION },
            { property: "og:url", content: CANONICAL },
            { property: "og:site_name", content: PARISH.name },
        ],
        links: [{ rel: "canonical", href: CANONICAL }],
    }),
    component: BecomingCatholicPage,
})

const FOR_ITEMS = [
    "You've never been baptized, and you're wondering what it would mean to be.",
    "You were baptized in another church — Lutheran, Baptist, Methodist, Orthodox, Anglican, Presbyterian, non-denominational, something else — and you're thinking about becoming Catholic.",
    "You were baptized Catholic as a child but it stopped there. No First Communion, no Confirmation, maybe no memory of any of it.",
    "You've been coming to Mass with your spouse or your kids for years, and you'd like to stop being the one who stays in the pew.",
    "You were raised Catholic, you've been away a long time, and you don't know how to walk back in.",
    "You aren't sure you belong on this list at all. That's the most common reason people write to us.",
]

const NEXT_STEPS = [
    {
        title: "You send this form.",
        body: "It takes about a minute. Most of it is optional.",
    },
    {
        title: "Someone writes back.",
        body: "A real person here reads it — not a mailing list. They'll suggest a time to talk, in person or on the phone, whichever you'd rather.",
    },
    {
        title: "You talk.",
        body: "Half an hour, mostly them listening. You can ask anything. Nothing you say makes you ineligible for anything.",
    },
    {
        title: "You decide what's next.",
        body: "Come to a session. Or think about it. Or write back in a year. The door doesn't close.",
    },
]

const FAQ = [
    {
        q: "Do I have to become Catholic?",
        a: "No. People come for a year, ask everything they've ever wanted to ask, and decide it isn't for them. That's a real outcome and it's an honest one. Nobody chases you.",
    },
    {
        q: "Does it cost anything?",
        a: "No. There's no fee. If a book gets handed out, it's given to you.",
    },
    {
        q: "I don't know anything about the Bible or the Church. Is that a problem?",
        a: "It's the normal starting point. Most people in the room can't find a book of the Bible without the index either, and the questions people are most embarrassed to ask are usually the ones everyone else was also wondering about.",
    },
    {
        q: "Can I bring someone?",
        a: "Please do. A spouse, a friend, whoever makes the door easier to walk through. They don't have to be Catholic and they don't have to sign anything.",
    },
    {
        q: "I was baptized somewhere, but I have no idea where and there's no certificate.",
        a: "Very common, and it's not your problem to solve. Parishes and churches keep registers, we know how to write to them, and we've done it plenty of times with less to go on than you'd think. A city, a decade, a grandmother's church — often that's enough.",
    },
    {
        q: "You might have heard this called OCIA — or RCIA.",
        a: "Same thing. The Church updated the name a few years ago and most of us still slip and say the old one. If someone told you to “sign up for RCIA,” you're in the right place.",
    },
]

function BecomingCatholicPage() {
    // Resolved server-side on the `_public` layout, so it is correct on first
    // paint with no romcal in the client bundle. Keyed on the day's liturgical
    // COLOUR — which romcal emits reliably — rather than on the season string.
    const { color } = useLoaderData({ from: "/_public" })
    const seasonalLine = seasonalLineFor(color)

    return (
        <NarthexColumn>
            <header className="pt-8 pb-6 sm:pt-12 sm:pb-8">
                <p className="animate-fade-up stagger-1 font-semibold text-2xs text-muted-foreground/70 uppercase tracking-[0.18em]">
                    {PARISH.name}
                </p>
                <h1 className="animate-fade-up stagger-2 mt-3 font-semibold text-display text-foreground leading-[1.05] tracking-[-0.02em]">
                    Becoming Catholic
                </h1>
                <p className="animate-fade-up stagger-3 mt-5 text-lead text-muted-foreground leading-[1.65]">
                    However you got here — curious, returning, or just following
                    someone you love — there's a way in. It starts with a
                    conversation, not a commitment.
                </p>
                {seasonalLine && (
                    <p className="animate-fade-up stagger-3 mt-3 text-muted-foreground/80 text-sm">
                        {seasonalLine}
                    </p>
                )}
                {/* Below sm the margin track collapses, so the seasonal thread
                    becomes a horizontal rule here instead. */}
                <div className="narthex-hrule animate-atmos-in mt-8 sm:hidden" />
            </header>

            <p className="narthex-lead animate-fade-up stagger-4 text-lead text-muted-foreground leading-[1.65]">
                Every year a group of adults at St. Michael meets to ask
                questions about the Catholic faith — what Catholics believe, why
                we do what we do at Mass, and what it would mean to belong. Some
                of them join the Church at the end of it. Some don't. Both are
                honest outcomes, and nobody is asked to decide anything on the
                way in.
            </p>

            {/* ── The form ────────────────────────────────────────────────
                No panel, no card, no shadow. The form is a REGION of the page,
                separated by space and by the margin rule, not by elevation — a
                floating white card over an atmospheric background is exactly
                the generic composition this design set out to avoid. Here the
                page is the paper and the fields are pressed into it. */}
            {/* biome-ignore lint/correctness/useUniqueElementIds: the skip-link
                target must be a stable, well-known id — the anchor lives in the
                Narthex shell, and a useId() value would change every render. */}
            <main
                id="main"
                className="animate-fade-up stagger-5 scroll-mt-6 pt-[var(--space-section)]"
            >
                <h2 className="font-heading font-semibold text-foreground text-section">
                    Tell us about yourself
                </h2>
                <p className="mt-3 text-muted-foreground">
                    Just enough for someone to get back to you. Two of these are
                    required; the rest are here if you feel like it.
                </p>
                <p className="mt-4 border-gold/40 border-l-2 py-1 pl-3 text-muted-foreground">
                    It's a form because a form is easier than a phone call.
                    That's all it is.
                </p>

                <div className="mt-[var(--space-group)]">
                    <SignupForm />
                </div>
            </main>

            {/* ── Everything below is for the person who needs convincing. ── */}

            <NarthexSection
                eyebrow="Who it's for"
                className="pt-[var(--space-section)]"
            >
                <h2 className="font-heading font-semibold text-foreground text-section">
                    This is for you if…
                </h2>
                <ul className="mt-5 space-y-4">
                    {FOR_ITEMS.map((item) => (
                        <li
                            key={item}
                            className="border-gold/30 border-l-2 pl-4 text-foreground/90"
                        >
                            {item}
                        </li>
                    ))}
                </ul>
                <p className="mt-5 text-muted-foreground">
                    You don't need to know which one you are. That's what the
                    first conversation is for.
                </p>
            </NarthexSection>

            <NarthexSection
                eyebrow="What happens"
                className="pt-[var(--space-section)]"
            >
                <h2 className="font-heading font-semibold text-foreground text-section">
                    What actually happens
                </h2>
                <ol className="mt-5 space-y-5">
                    {NEXT_STEPS.map((step, index) => (
                        <li key={step.title} className="flex gap-4">
                            <span
                                aria-hidden="true"
                                className="mt-0.5 shrink-0 font-heading font-semibold text-2xl text-gold leading-none"
                            >
                                {index + 1}
                            </span>
                            <span>
                                <span className="block font-semibold text-foreground">
                                    {step.title}
                                </span>
                                <span className="mt-1 block text-muted-foreground">
                                    {step.body}
                                </span>
                            </span>
                        </li>
                    ))}
                </ol>
                <p className="mt-6 text-muted-foreground">
                    The group meets weekly through the fall and winter. You can
                    come to one and see what you think.
                </p>
            </NarthexSection>

            <NarthexSection
                eyebrow="Privacy"
                className="pt-[var(--space-section)]"
            >
                <h2 className="font-heading font-semibold text-foreground text-section">
                    What happens to what you write here
                </h2>
                <div className="mt-5 space-y-4 text-muted-foreground">
                    <p>
                        This goes to the parish staff who run the program.
                        Nobody else sees it. It isn't published, it isn't shared
                        with other parishes or the diocese, and it isn't sold or
                        used for fundraising.
                    </p>
                    <p>
                        We'll keep it while we're in touch with you. If you'd
                        rather we deleted it, say so at any point and we will.
                    </p>
                    <p>
                        Sending this doesn't sign you up for anything or add you
                        to any list.
                    </p>
                </div>
            </NarthexSection>

            <NarthexSection
                eyebrow="Questions"
                className="pt-[var(--space-section)]"
            >
                <h2 className="font-heading font-semibold text-foreground text-section">
                    Questions people actually ask
                </h2>
                <dl className="mt-5 space-y-6">
                    {FAQ.map((entry) => (
                        <div key={entry.q}>
                            <dt className="font-semibold text-foreground">
                                {entry.q}
                            </dt>
                            <dd className="mt-1.5 text-muted-foreground">
                                {entry.a}
                            </dd>
                        </div>
                    ))}
                </dl>
            </NarthexSection>

            <div className="animate-fade-up stagger-6 pt-[var(--space-section)]">
                <NarthexFooter />
            </div>
        </NarthexColumn>
    )
}
