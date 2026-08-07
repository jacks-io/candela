import { createFileRoute, redirect } from "@tanstack/react-router"

export const Route = createFileRoute("/settings/kiosk")({
    beforeLoad: () => {
        throw redirect({ to: "/settings" })
    },
    component: () => null,
})
