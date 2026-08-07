import { Clock } from "lucide-react"

interface RecordMetadataProps {
    createdAt: string | Date
    updatedAt?: string | Date | null
    createdBy?: string | null
}

function formatTimestamp(value: string | Date): string {
    const date = typeof value === "string" ? new Date(value) : value
    const datePart = date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
    })
    const timePart = date.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
    })
    return `${datePart} at ${timePart}`
}

function withinOneSecond(a: Date, b: Date): boolean {
    return Math.abs(a.getTime() - b.getTime()) < 1000
}

export function RecordMetadata({
    createdAt,
    updatedAt,
    createdBy,
}: RecordMetadataProps) {
    const created =
        typeof createdAt === "string" ? new Date(createdAt) : createdAt
    const updated = updatedAt
        ? typeof updatedAt === "string"
            ? new Date(updatedAt)
            : updatedAt
        : null

    const showUpdated = updated && !withinOneSecond(created, updated)

    return (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock size={12} className="shrink-0" />
            <span>
                Created {formatTimestamp(created)}
                {createdBy && ` by ${createdBy}`}
            </span>
            {showUpdated && (
                <>
                    <span className="mx-0.5">&middot;</span>
                    <span>Updated {formatTimestamp(updated)}</span>
                </>
            )}
        </div>
    )
}
