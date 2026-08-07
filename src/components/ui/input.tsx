import type * as React from "react"

import { cn } from "#/lib/utils"

function Input({
    className,
    type,
    inputSize = "default",
    ...props
}: React.ComponentProps<"input"> & {
    /**
     * "touch" is 44px — the WCAG 2.2 AA minimum target size. Use on the kiosk,
     * public pages, and anything used on a tablet. BACKLOG A11Y-6.
     */
    inputSize?: "default" | "touch"
}) {
    return (
        <input
            type={type}
            data-slot="input"
            className={cn(
                "file:text-foreground placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground dark:bg-input/30 border-input w-full min-w-0 rounded-md border bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
                inputSize === "touch" ? "h-11" : "h-9",
                "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                "aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
                className,
            )}
            {...props}
        />
    )
}

export { Input }
