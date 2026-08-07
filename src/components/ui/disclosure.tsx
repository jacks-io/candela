import { ChevronDown } from "lucide-react"
import { type ReactNode, useState } from "react"

interface DisclosureProps {
    label: string
    filledCount?: number
    defaultOpen?: boolean
    children: ReactNode
}

export function Disclosure({
    label,
    filledCount = 0,
    defaultOpen = false,
    children,
}: DisclosureProps) {
    const [open, setOpen] = useState(defaultOpen)
    const [overflowVisible, setOverflowVisible] = useState(defaultOpen)

    function toggle() {
        setOpen((prev) => {
            if (prev) setOverflowVisible(false)
            return !prev
        })
    }

    return (
        <div className="mt-1.5">
            <button
                type="button"
                aria-expanded={open}
                onClick={toggle}
                className="group flex items-center gap-1.5 py-1 text-[13px] font-semibold text-muted-foreground/80 transition-colors hover:text-foreground"
            >
                <span className="leading-none">
                    {open ? "\u2212" : "+"}
                </span>
                <span>{label}</span>
                <ChevronDown
                    size={13}
                    className="disclosure-chevron"
                    data-open={open}
                />
                {!open && filledCount > 0 && (
                    <span className="ml-1 inline-flex items-center rounded-full bg-gold/15 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-gold">
                        {filledCount} filled
                    </span>
                )}
            </button>
            <div
                className="disclosure-panel"
                data-open={open}
                onTransitionEnd={() => {
                    if (open) setOverflowVisible(true)
                }}
            >
                <div
                    className="disclosure-inner"
                    style={{ overflow: overflowVisible ? "visible" : "hidden" }}
                >
                    <div className="pt-2">
                        {children}
                    </div>
                </div>
            </div>
        </div>
    )
}
