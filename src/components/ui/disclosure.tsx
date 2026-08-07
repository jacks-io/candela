import { ChevronDown } from "lucide-react"
import { type ReactNode, useId, useState } from "react"
import { cn } from "#/lib/utils"

interface DisclosureProps {
    label: string
    filledCount?: number
    defaultOpen?: boolean
    /** Merged onto the wrapper. */
    className?: string
    /**
     * Merged onto the trigger row, last, through `cn()`.
     *
     * The default is a 13px muted whisper about 26px tall, which is fine beside
     * a dense admin form and fails the 44px target minimum on a public one.
     * Touch-first surfaces pass their own type and height here.
     */
    triggerClassName?: string
    /** Merged onto the `{n} filled` pill. */
    badgeClassName?: string
    children: ReactNode
}

export function Disclosure({
    label,
    filledCount = 0,
    defaultOpen = false,
    className,
    triggerClassName,
    badgeClassName,
    children,
}: DisclosureProps) {
    const [open, setOpen] = useState(defaultOpen)
    const [overflowVisible, setOverflowVisible] = useState(defaultOpen)
    const panelId = useId()

    function toggle() {
        setOpen((prev) => {
            if (prev) setOverflowVisible(false)
            return !prev
        })
    }

    return (
        <div className={cn("mt-1.5", className)}>
            <button
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={toggle}
                className={cn(
                    "group flex items-center gap-1.5 py-1 text-[13px] font-semibold text-muted-foreground/80 transition-colors hover:text-foreground",
                    triggerClassName,
                )}
            >
                <span className="leading-none">{open ? "\u2212" : "+"}</span>
                <span>{label}</span>
                <ChevronDown
                    size={13}
                    className="disclosure-chevron"
                    data-open={open}
                />
                {!open && filledCount > 0 && (
                    <span
                        className={cn(
                            "ml-1 inline-flex items-center rounded-full bg-gold/15 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-gold",
                            badgeClassName,
                        )}
                    >
                        {filledCount} filled
                    </span>
                )}
            </button>
            {/*
                `inert` when collapsed removes the contents from the tab order
                and the accessibility tree. Without it a keyboard user tabs into
                invisible fields with no way to tell where focus went — the panel
                is always rendered and collapse is CSS-only. `hidden` cannot be
                used here because display:none would kill the height transition.
            */}
            <div
                id={panelId}
                className="disclosure-panel"
                data-open={open}
                inert={!open}
                onTransitionEnd={() => {
                    if (open) setOverflowVisible(true)
                }}
            >
                <div
                    className="disclosure-inner"
                    style={{ overflow: overflowVisible ? "visible" : "hidden" }}
                >
                    <div className="pt-2">{children}</div>
                </div>
            </div>
        </div>
    )
}
