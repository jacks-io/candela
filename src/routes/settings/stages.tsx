import { createFileRoute, redirect } from "@tanstack/react-router"

export const Route = createFileRoute("/settings/stages")({
    beforeLoad: () => {
        throw redirect({ to: "/settings" })
    },
    component: () => null,
})
