import { createFileRoute, redirect } from "@tanstack/react-router"

/**
 * `/rcia` → `/becoming-catholic`.
 *
 * "Becoming Catholic" is canonical: being *found* matters as much as being
 * understood, and nobody searches for "join". These aliases exist because the
 * URL gets said out loud from the ambo and printed in a bulletin, and because
 * the person who was told "you need to sign up for RCIA" by their
 * mother-in-law is searching for that word right now.
 *
 * Machine-facing, not copy. `OCIA` and `RCIA` never render on the page above
 * the fold — nobody is asked to learn a word to get in.
 *
 * Declared inside `_public` so the redirect itself never renders app chrome.
 */
export const Route = createFileRoute("/_public/rcia")({
    beforeLoad: () => {
        throw redirect({ to: "/becoming-catholic", replace: true })
    },
})
