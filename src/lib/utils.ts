import type { ClassValue } from "clsx"
import { clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs))
}

// ============================================================================
// Date Policy
//
// PostgreSQL `date` columns store calendar dates with NO timezone.
// Supabase returns them as "YYYY-MM-DD" strings.
//
// PROBLEM: `new Date("2026-03-04")` parses as UTC midnight, which shifts the
// displayed day-of-week backward in western timezones (e.g. PST shows Tue
// instead of Wed).
//
// RULES:
//   1. To DISPLAY a date-only string → use `parseLocalDate(str)`
//   2. To CREATE a "YYYY-MM-DD" string from a Date → use `toDateString(date)`
//   3. To get today's date string → use `todayDateString()`
//   4. NEVER use `new Date(dateStr)` on a "YYYY-MM-DD" string
//   5. NEVER use `date.toISOString().split("T")[0]` to extract a date string
// ============================================================================

/**
 * Parse a "YYYY-MM-DD" string as local midnight.
 * Use this whenever you need a Date object for display (toLocaleDateString,
 * day-of-week, comparisons against other local dates, etc.).
 */
export function parseLocalDate(dateStr: string): Date {
    return new Date(dateStr + "T00:00:00")
}

/**
 * Format a Date as "YYYY-MM-DD" using the local timezone.
 * Use this whenever you need to produce a date string for the database,
 * comparisons, or form defaults.
 */
export function toDateString(date: Date): string {
    const y = date.getFullYear()
    const m = String(date.getMonth() + 1).padStart(2, "0")
    const d = String(date.getDate()).padStart(2, "0")
    return `${y}-${m}-${d}`
}

/**
 * Get today's date as a "YYYY-MM-DD" string in the local timezone.
 */
export function todayDateString(): string {
    return toDateString(new Date())
}
