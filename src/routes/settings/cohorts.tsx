import { createFileRoute, redirect } from "@tanstack/react-router"

export const Route = createFileRoute("/settings/cohorts")({
    beforeLoad: () => {
        throw redirect({ to: "/settings" })
    },
    component: () => null,
})
