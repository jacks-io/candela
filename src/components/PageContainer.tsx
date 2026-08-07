import type { ReactNode } from "react"

const widthMap = {
    sm: "max-w-xl",
    md: "max-w-2xl",
    lg: "max-w-4xl",
    xl: "max-w-6xl",
    "7xl": "max-w-7xl",
} as const

export default function PageContainer({
    children,
    maxWidth = "7xl",
}: {
    children: ReactNode
    maxWidth?: keyof typeof widthMap
}) {
    return (
        <main
            className={`mx-auto px-4 py-6 md:px-8 md:py-8 ${widthMap[maxWidth]}`}
        >
            {children}
        </main>
    )
}
