import { format, parse } from "date-fns"
import { CalendarIcon } from "lucide-react"
import { useState } from "react"
import { Button } from "#/components/ui/button"
import { Calendar } from "#/components/ui/calendar"
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "#/components/ui/popover"
import { cn } from "#/lib/utils"

interface DatePickerProps {
    /**
     * Binds a `<label htmlFor>` to the trigger. `button` is a labelable
     * element, so the association is valid and the label becomes a hit target.
     */
    id?: string
    value: string
    onChange: (value: string) => void
    className?: string
}

export function DatePicker({
    id,
    value,
    onChange,
    className,
}: DatePickerProps) {
    const [open, setOpen] = useState(false)

    const selected = value ? parse(value, "yyyy-MM-dd", new Date()) : undefined

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    id={id}
                    variant="outline"
                    className={cn(
                        "w-full justify-start text-left font-normal",
                        !value && "text-muted-foreground",
                        className,
                    )}
                >
                    <CalendarIcon className="mr-2 size-4" />
                    {value ? (
                        format(selected!, "PPP")
                    ) : (
                        <span>Pick a date</span>
                    )}
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                    mode="single"
                    selected={selected}
                    onSelect={(day) => {
                        onChange(day ? format(day, "yyyy-MM-dd") : "")
                        setOpen(false)
                    }}
                    defaultMonth={selected}
                />
            </PopoverContent>
        </Popover>
    )
}
