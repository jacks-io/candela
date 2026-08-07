import { createFileRoute, redirect } from "@tanstack/react-router"

export const Route = createFileRoute("/settings/parish")({
    beforeLoad: () => {
        throw redirect({ to: "/settings" })
    },
    component: () => null,
})
